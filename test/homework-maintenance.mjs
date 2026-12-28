import test from 'node:test';
import assert from 'node:assert/strict';
import { WeeklyService } from '../lib/service.js';
import { createTools } from '../lib/tools.js';
import { undoFor } from '../lib/plan.js';
import { renderTeacherPage } from '../lib/teacher-page.js';

const classId = '10000000-0000-4000-8000-000000000001';
const homeworkId = '10000000-0000-4000-8000-000000000002';
const studentId = '10000000-0000-4000-8000-000000000003';
const host = 'https://teach.tongchengweilai.com';
const token = 'fixture';
const target = {classId, homeworkId};
const service = Object.create(WeeklyService.prototype);
service.requireTeacher = async () => ({host,token});
const tools = createTools(service);
const tool = operation => tools.find(t => t.name === 'tiku_weekly_homework_' + operation);

for (const operation of ['delete','reset']) {
  test(operation + ' uses a scoped preview, confirmation, retries and safe errors', async t => {
    const reset = operation === 'reset';
    const args = reset ? {...target,studentId} : target;
    const calls = [];
    let status = 200;
    t.mock.method(globalThis,'fetch', async (url, init) => {
      calls.push({url:new URL(url),init});
      if (status !== 200) return Response.json({error:'secret title'}, {status});
      if (calls.length === 1) return Response.json(reset
        ? {ok:true,student_name:'甲',has_submission:false,message:'尚未提交，无需重置'}
        : {ok:true,title:'作业',tasks:[],recipient_count:2});
      return Response.json({ok:true,idempotent:calls.length===3});
    });
    const preview = await tool(operation).execute(args);
    assert.equal(preview.ok,true);
    if (reset) assert.equal(preview.has_submission,false);
    else assert.match(preview.risk,/撤回/);
    for (const expected of [false,true]) {
      const reply = await tool(operation).execute({...args,confirm:true,...(reset ? {reason:'订正'} : {})});
      assert.equal(reply.idempotent,expected);
    }
    calls.forEach(({url,init},i) => {
      assert.equal(init.headers.Authorization,'Bearer fixture');
      assert.equal(url.origin,'https://tiku.tongchengweilai.com');
      assert.equal(url.pathname,'/api/teacher/homework-v2/'+homeworkId+(reset?'/students/'+studentId+'/reset':''));
      if (reset) {
        assert.equal(init.method,'POST');
        assert.deepEqual(JSON.parse(init.body),{class_id:classId,confirm:i>0,...(i?{reason:'订正'}:{})});
      } else {
        assert.equal(init.method,'DELETE');
        assert.deepEqual(Object.fromEntries(url.searchParams),{class_id:classId,[i?'confirm':'dry_run']:'1'});
      }
    });
    for (const [http,code] of [[403,'FORBIDDEN'],[404,'NOT_FOUND'],...(!reset?[[409,'TASK_CHAIN_CONFLICT']]:[])]) {
      status = http;
      const r = await tool(operation).execute({...args,confirm:true});
      assert.equal(r.error.code,code);
      assert.doesNotMatch(JSON.stringify(r),/secret title/);
    }
    const before = calls.length;
    assert.equal((await tool(operation).execute({...args,classId:null})).error.code,'NO_CLASS');
    assert.equal((await tool(operation).execute({...args,confirm:'true'})).error.code,'BAD_REQUEST');
    if (reset) assert.equal((await tool(operation).execute(target)).error.code,'BAD_REQUEST');
    assert.equal(calls.length,before);
  });
}

test('undo uses published task IDs, skips previously published rows and resumes after a partial failure', async t => {
  const step = {id:'tasks.publish'};
  const context = {classId,courseId:'course',lessonId:'lesson'};
  const result = {payload:['task-a','old','task-b'].map((id,i)=>({data:{idempotent:i===1,
    task:{id,task_type:'homework',stage:'in_class',ref_id:homeworkId,revision:2}}}))};
  const calls = [];
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    const body = JSON.parse(init.body);
    calls.push(body.task_id);
    assert.equal(body.action,'withdraw');
    assert.equal(body.class_id,classId);
    assert.equal(body.task_type,'homework');
    assert.equal(body.stage,'in_class');
    assert.equal(body.ref_id,homeworkId);
    assert.equal(body.expected_revision,2);
    if (calls.length === 2) return Response.json({}, {status:503});
    return Response.json({success:true});
  });
  const undo = undoFor(step,context);
  await assert.rejects(undo.run(host,token,result));
  await undo.run(host,token,result);
  assert.deepEqual(calls,['task-a','task-b','task-b']);
});

test('legacy draft resolves the exact reference within the lesson before withdrawing', async t => {
  const ids = [];
  t.mock.method(globalThis,'fetch', async (url,init) => {
    if(init.method==='GET') return Response.json({data:{tasks:[
      {id:'other',task_type:'homework',stage:'after_class',ref_id:homeworkId},
      {id:'exact',task_type:'homework',stage:'in_class',ref_id:homeworkId},
    ]}});
    ids.push(JSON.parse(init.body).task_id);
    return Response.json({success:true});
  });
  const undo = undoFor({id:'tasks.publish'},{classId,courseId:'course',lessonId:'lesson',homeworkId},
    {tasks:[{taskType:'homework',stage:'in_class'}]});
  await undo.run(host,token,{});
  assert.deepEqual(ids,['exact']);
});

test('teacher panel script parses with a single confirmation dialog', () => {
  const html = renderTeacherPage({host});
  assert.match(html,/id="hwConsent"/);
  for (const script of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(script[1]);
});

test('roster reads only the selected class and roster, without maintenance previews', async t=>{
  const sut=Object.create(service);
  sut.assertClassUsable=async (_,__,___,id)=>assert.equal(id,classId);
  const paths=[];
  let match=true;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const u=new URL(url);
    paths.push([opts.method||'GET',u.pathname]);
    if(u.pathname.endsWith('/homework')){
      assert.equal(u.searchParams.get('class_id'),'eq.'+classId);
      return Response.json(match?[{id:homeworkId,class_id:classId}]:[]);
    }
    return Response.json({students:[]});
  });
  await sut.homeworkRoster(target);
  assert.deepEqual(paths,[['GET','/sb/rest/v1/homework'],['GET','/api/teacher/homework-v2/'+homeworkId+'/roster']]);
  match=false;
  await assert.rejects(sut.homeworkRoster(target),/找不到该班级/);
  assert.equal(paths.length,3);
});

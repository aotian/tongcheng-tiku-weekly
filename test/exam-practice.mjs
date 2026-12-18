import test from 'node:test';
import assert from 'node:assert/strict';
import {createTools} from '../lib/tools.js';
import {WeeklyService} from '../lib/service.js';
import {renderTeacherPage} from '../lib/teacher-page.js';
import {buildTaskChain} from '../lib/api.js';
import {renderCoursewarePair,buildCourseSpec} from '../lib/courseware-v2.js';
import {extractPractice} from '../lib/practice-set.js';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const [classId,examId,studentId,courseId,lessonId,taskId,newExamId]=Array.from({length:7},(_,i)=>'10000000-0000-4000-8000-00000000000'+i);
const previewKey='a'.repeat(64);
const service=Object.create(WeeklyService.prototype);
service.requireTeacher=async()=>({host:'https://teach.tongchengweilai.com',token:'fixture',userId:'teacher'});
service.assertClassUsable=async(_h,_t,_u,id)=>assert.equal(id,classId);
const tools=createTools(service);
const tool=op=>tools.find(t=>t.name==='tiku_weekly_exam'+op);
test('exam maintenance uses teacher endpoints, scoped previews and no write retries',async t=>{
  const calls=[];
  let conflict=false;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const body=JSON.parse(init.body||'{}');
    calls.push({path:new URL(url).pathname,body,method:init.method});
    if(conflict)return Response.json({error:'仍有绑定',code:'EXAM_BOUND_PUBLISHED'},{status:409});
    return Response.json({success:true,data:init.method==='GET'?[]:{applied:body.confirm,previewKey}});
  });
  const pair={classId,examId};
  for(const [name,args,suffix] of [['_reset',{...pair,studentId},examId+'/students/'+studentId+'/reset'],
    ['_archive',pair,examId+'/archive'],['_replace',{...pair,courseId,lessonId,taskId,newExamId},'replace']]){
    const t=tool(name);
    assert.equal((await t.execute(args)).applied,false);
    assert.equal(calls.at(-1).path,'/api/teacher/exams/'+suffix);
    assert.equal(calls.at(-1).body.confirm,false);
    assert.equal((await t.execute({...args,confirm:true})).ok,false);
    assert.equal((await t.execute({...args,confirm:true,previewKey})).applied,true);
  }
  assert.equal(calls.length,6);
  assert.equal((await tool('_reset').execute({...pair,taskId,studentId})).ok,false);
  assert.equal((await tool('_archive').execute({...pair,confirm:'true'})).ok,false);
  assert.equal((await tool('_preview').execute(pair)).url,'https://teach.tongchengweilai.com/exam-do.html?preview=teacher&id='+examId);
  await tool('s').execute({classId,lessonId,courseId});
  await tool('_detail').execute(pair);
  await tool('_audit').execute(pair);
  assert.ok(calls.slice(6).every(c=>c.method==='GET'));
  conflict=true;
  assert.equal((await tool('_archive').execute(pair)).error.code,'EXAM_BOUND_PUBLISHED');
  assert.equal(calls.length,11);
  assert.throws(()=>buildTaskChain({classId,courseId,tasks:['entrance','exit'].map(stage=>({stage,taskType:'exam',refId:examId}))}),/重复/);
  const html=renderTeacherPage({host:'https://teach.tongchengweilai.com'});
  assert.match(html,/考试管理/);
  for(const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new Function(m[1]);
});
const practice=Array.from({length:5},(_,i)=>({stem:'小明原有 '+(i+1)+' 支笔，又买了 3 支，一共有多少支？',difficulty:i+1,
  sourcePage:1,originalNo:i+1,answer:'答案样本'+(i+4),steps:['内部步骤'+i],extra:'私有标注'}));
const example={problem:'计算加法',title:'例题一',steps:[{label:'列式',text:'先求总数'}],practice};
test('independent five-star sets after examples, including custom slides; no keys in student file',()=>{
  for(const input of [
    {preset:'math',title:'加法',examples:[example,{...example,title:'例题二'}]},
    {preset:'math',slides:[{type:'worked-example',...example}]},
    {preset:'math',slides:[{type:'worked-example',...example,practice:undefined},{type:'practice-set',problems:practice}]},
  ]){
    const spec=buildCourseSpec(input);
    const sets=spec.course.slides.filter(s=>s.type==='practice-set');
    assert.equal(sets.length,input.examples?.length||1);
    for(const set of sets){
      assert.equal(spec.course.slides[spec.course.slides.indexOf(set)-1].type,'worked-example');
      assert.deepEqual(set.problems.map(q=>q.difficulty),[1,2,3,4,5]);
    }
    const {studentHtml,teacherHtml}=renderCoursewarePair(input,spec);
    assert.match(teacherHtml,/内部步骤4/);
    assert.match(teacherHtml,/答案样本8/);
    assert.doesNotMatch(studentHtml,/内部步骤|答案样本|私有标注/);
    assert.match(studentHtml,/小明原有 5/);
    for(const m of studentHtml.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1]);
  }
  for(const bad of [practice.slice(1),practice.map(q=>({...q,difficulty:1})),practice.map(q=>({...q,sourcePage:0})),practice.map(q=>({...q,stem:'答案：选B'}))])
    assert.throws(()=>buildCourseSpec({preset:'math',example:{...example,practice:bad}}),e=>e.code==='BAD_PRACTICE_SET');
});
test('PDF extraction is scoped by file and page, requires consent, never commits',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'practice-fixture-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const files=['a','b'].map(n=>({localPath:join(dir,n+'.pdf'),pages:[2]}));
  for(const f of files)writeFileSync(f.localPath,'%PDF-1.4 fixture');
  const calls=[];
  const mock={requireTeacher:service.requireTeacher,paperIntake:{
    async parseDocumentRemote(){calls.push('pdf');return {data:{images:[{page:2,url:'fixture-page2'}]}}},
    async parseImportQuestionsRemote(_h,_t,args){assert.equal(args.job_id,undefined);assert.deepEqual(args.image_urls,['fixture-page2']);calls.push('questions');return {data:{questions:[{content:'3. 计算',analysis:'先列式'}]}}}
  }};
  const input={cleanOriginal:true,files};
  await assert.rejects(extractPractice(mock,{files}),/无学生作答/);
  const {previewKey}=await extractPractice(mock,input);
  await assert.rejects(extractPractice(mock,{...input,files:files.slice(1),confirm:true,previewKey}),/重新预演/);
  assert.equal(calls.length,0);
  const result=await extractPractice(mock,{...input,confirm:true,previewKey});
  assert.deepEqual(result.candidates.map(x=>[x.source,x.sourcePage,x.originalNo]),[['a.pdf',2,'3'],['b.pdf',2,'3']]);
  assert.equal(calls.length,4);
});

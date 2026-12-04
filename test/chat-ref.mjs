import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePlan,runStep} from '../lib/plan.js';
import {Runner} from '../lib/runner.js';

const hw='11111111-1111-4111-8111-111111111111';
const exam='22222222-2222-4222-8222-222222222222';
const post='33333333-3333-4333-8333-333333333333';
test('群卡预演、发布和重试使用同一个资源 ID；改截止使用卡片 ID',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,req)=>{
    calls.push({path:new URL(url).pathname,body:JSON.parse(req.body)});
    return Response.json({message:{id:'message-id',task:{post_id:post}}});
  });
  const ctx={host:'https://example.test',token:'fixture',teacherId:'teacher',context:{classId:'c'},resolved:{homeworkId:'stale'},step3:{chat:{kind:'homework',refId:' '+hw+' ',groupId:'g',dueDate:'2030-01-01'}}};
  const run=id=>runStep({id},ctx);
  const compiled=()=>compilePlan(ctx).steps.map(s=>s.id);
  assert.ok(compiled().includes('chat.due'));
  await run('chat.push');assert.equal(calls.at(-1).body.homework_id,hw);
  await run('chat.due');assert.equal(calls.at(-1).path,'/api/teacher/chat/tasks/'+post+'/due');
  ctx.step3.homework={existingHomeworkId:hw,title:'作业',dueDate:'2030-01-01',items:[{questionId:hw,score:100}]};
  ctx.step3.chat.refId=' ';ctx.resolved={};
  assert.ok(compiled().includes('chat.push'));
  const result=await run('homework.update');assert.equal(ctx.resolved.homeworkId,hw);
  ctx.resolved=new Runner().resolvedFrom({payload:{context:{}},steps:[{id:'homework.update',status:'ok',result}]});
  assert.equal(ctx.resolved.homeworkId,hw);
  await run('chat.push');assert.equal(calls.at(-1).body.homework_id,hw);
  delete ctx.step3.homework;ctx.step3.exam={existingExamId:exam};ctx.step3.chat.kind='exam';
  await run('chat.push');assert.equal(calls.at(-1).body.exam_id,exam);
  delete ctx.step3.exam;ctx.resolved={};const count=calls.length;
  await assert.rejects(run('chat.push'),/考试 ID/);await assert.rejects(run('chat.due'),/卡片 ID/);
  assert.equal(calls.length,count);
});

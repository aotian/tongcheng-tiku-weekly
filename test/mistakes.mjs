import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mistakeGuide } from '../lib/mistakes.js';
import { createTools } from '../lib/tools.js';

const marked = [
  {no:'15', original:'B', correct:'B', reason:'反弹路径周期8，2025除以8余1，落点I', status:'已掌握'},
  {no:'16', correct:60, reason:'中心对称拼成长方形10×6', cause:'不会转化'},
  {no:'17', original:6, correct:8, reason:'翻折得DA=DB，AB+2(AB−3)=18', cause:'概念不清'},
  {no:'18', original:'6或9', correct:'3或9', reason:'分类正确，A′在DC上时A′C=2，面积为3', cause:'计算错误'},
  {no:'13(1)', reason:'旋转中心C未标字母，下标书写不规范', cause:'书写不规范'},
  {no:'13(2)', correct:'3a/2', original:'思路中断', correction:'点O误写成点C，混淆S△ABC和S△A1BC，缺少旋转前后图形全等的依据', cause:'思路中断'},
];

test('随包与本机规则及六题分析口径', async t=>{
  const root=await mkdtemp(join(tmpdir(),'mistakes-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const guide=await mistakeGuide(root);
  for(const q of marked) assert.ok(guide.includes(q.cause ?? q.status));
  assert.equal(2025%8,1);
  assert.equal(10*6,marked[1].correct);
  assert.equal((18+6)/3,marked[2].correct);
  assert.notEqual(marked[3].original,marked[3].correct);
  assert.ok(guide.includes('订正') && guide.includes('无法辨认'));
  const path=join(root,'.codex/skills/tongcheng-mistake-analysis');
  await mkdir(path,{recursive:true});
  await writeFile(join(path,'SKILL.md'),'教师本机规则');
  assert.equal(await mistakeGuide(root),'教师本机规则');
});

test('只读鉴权、多人和零人确认、本班 ID 匹配、排重和知识点检索',async t=>{
  const calls=[];
  const seen=[];
  t.mock.method(globalThis,'fetch',async(url,req)=>{
    const u=new URL(url);
    seen.push([req.method ?? 'GET',u.pathname]);
    if(u.pathname.endsWith('/knowledge_tree'))return Response.json([{id:123,name:'翻折'}]);
    return Response.json([{homework_items:{question_id:'used'}}]);
  });
  const service={
    requireTeacher:async()=>({host:'https://fixture.test',token:'test',userId:'teacher'}),
    assertClassUsable:async(_h,_t,user,id)=>assert.deepEqual([user,id],['teacher','c']),
    paperIntake:{listClassStudentsRemote:async()=>['a','b'].map(id=>({id,full_name:'同名'}))},
    knowledgeNodes:async({keyword})=>({nodes:[{id:123,name:keyword}]}),
    paperBankTool:async(action,args)=>{calls.push(action);return {questions:['used','new'].map(id=>({id,knowledge_id:123,content:'题干'}))}},
  };
  const tool=createTools(service).find(x=>x.name==='tiku_weekly_mistakes');
  assert.deepEqual(tool.parameters.required,['classId']);
  assert.equal(tool.parameters.additionalProperties,false);
  for(const [studentName,status] of [['同名','ambiguous'],['没有匹配','unmatched']]){
    const r=await tool.execute({classId:'c',studentName});
    assert.equal(r.match.status,status);assert.equal(r.match.selected,null);assert.equal(r.match.candidates.length,2);
  }
  assert.equal(seen.length,0);
  assert.equal((await tool.execute({classId:'c',photo:'fixture'})).error.code,'INVALID_MISTAKE_ARGS');
  const r=await tool.execute({classId:'c',studentId:'a',keywords:['翻折'],knowledgeIds:['123']});
  assert.deepEqual(r.completedQuestionIds,['used']);
  assert.deepEqual(r.topics.map(t=>t.questions.map(q=>q.questionId)),[['new'],['new']]);
  assert.deepEqual(calls,['bank_search','bank_search']);
  assert.ok(seen.every(([method,path])=>method==='GET' && /\/(homework_ai_suggestions|knowledge_tree)$/.test(path)));
});

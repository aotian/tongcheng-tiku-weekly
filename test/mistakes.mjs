import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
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

test('保存门槛、红蓝笔冲突与固定读者模板',async t=>{
  const {startReport,reportTool,panelReviews}=await import('../lib/mistake-reports.js');
  const dir=await mkdtemp(join(tmpdir(),'mistake-save-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const service={requireTeacher:async()=>({userId:'test',profile:{username:'private-login'}}),paperIntake:{store:{userDir:()=>dir}}};
  const reportId=startReport(service,'test',['known']);
  const questions=marked.map(q=>({
    number:q.no,verdict:q.status?'对':'错',original:String(q.original ?? '未作答'),correction:q.correction ?? '无订正',
    answer:String(q.correct ?? '标注旋转中心和下标'),verification:q.reason ? '核对过程：'+q.reason : '比较两三角形，利用旋转前后全等验证',
    plainTopic:({'15':'找出重复出现的规律','16':'把零散的图形拼在一起','17':'找到折起来一样长的边','18':'分别算出两种情况下的大小','13(1)':'把图上的点标清楚','13(2)':'图形转动后的位置和大小'})[q.no],
    studentTip:'先标出已知的量，再检查每一步，你可以做到！',
    topic:q.no==='15'?'周期规律':'几何',...(q.cause?{causes:[q.cause],steps:[q.reason ?? '比较旋转前后的图形'],location:q.reason ?? '混淆了两个三角形'}:{}),
  }));
  const record={questions,exercises:[],pending:[]};
  const save=()=>reportTool(service,'save',{reportId,record});
  const render=async audience=>(await reportTool(service,'render',{reportId,audience})).report;
  await assert.rejects(save(),{code:'举一反三不足'});
  record.exercises=['求矩形面积','变式计算'].map(prompt=>({topic:'几何',prompt,answer:'60',source:'自拟'}));
  questions[0].teacherConfirmation='确认';
  await assert.rejects(save(),{code:'确认仅限面板'});
  delete questions[0].teacherConfirmation;
  const valid=questions[0].verification;
  questions[0].verification='略';
  await assert.rejects(save(),{code:'验算不足'});
  questions[0].verification=valid;
  record.exercises[0].source='题库';record.exercises[0].questionId='fake';
  await assert.rejects(save(),{code:'题库候选无效'});
  record.exercises[0].questionId='known';
  questions[3].correction='9或3';
  assert.equal((await save()).pendingCount,0);
  record.questions[3].answer='7';record.questions[3].correction='3或9';
  await save();
  for(const audience of ['student','parent'])await assert.rejects(render(audience),{code:'待老师核对'});
  assert.match(await render('teacher'),/订正与验算答案不一致/);
  record.questions[3].answer='3或9';
  record.questions[3].verification+=' aotian admin tiku_weekly_mistakes private-login';
  await save();
  await assert.rejects(render('parent'),{code:'待老师核对'});
  const [item]=await panelReviews(service);
  await panelReviews(service,{...item,note:'已重新核对两种情况'});
  for(const audience of ['teacher','student','parent']){
    const output=await render(audience);
    const snapshot=new URL('./snapshots/mistakes-'+audience+'.txt',import.meta.url);
    assert.equal(output+'\n',(await readFile(snapshot,'utf8')).replace(/\r\n/g,'\n'));
    if(audience==='parent')assert.doesNotMatch(output,/第[0-9]+题/);
    if(audience==='student')assert.ok(output.includes(questions[3].studentTip));
    assert.doesNotMatch(output,/aotian|admin|tiku_weekly_|private-login/);
    if(audience==='student')assert.ok(output.indexOf('练习答案')>output.indexOf('变式计算'));
    if(audience==='parent')assert.doesNotMatch(output,/验算|△|全等/);
  }
  delete questions[0].verification;
  await assert.rejects(save(),{code:'缺少字段'});
  await assert.rejects(reportTool(service,'save',{reportId:'12345678-0000-4000-8000-123456789abc',record}),{code:'请先匹配学生'});
});

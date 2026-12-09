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
  const details=[
    ['周期规律','找出重复出现的规律','2025=8×253+1，落点与第一次相同，为I。'],
    ['中心对称与面积转化','拼图后求面积','中心对称不改变面积，拼合后10×6=60。','没有把两块阴影拼到一起','试着把一块转半圈，看看边能否正好接上。'],
    ['折叠中的线段相等','找到折起来一样长的边','代入AB=8，8+2×(8−3)=18，满足周长条件。','把未知边直接取成6，遗漏DA=DB','先给重合的两条边画上相同的记号吧。'],
    ['分类讨论与三角形面积','分别算出两种情况的面积','在DC上的情形，底2乘对应高3再除以2等于3；另一情形的9保留。','第一种情形把面积写成6，分类本身正确','两种情况分行写，算面积时记得除以二。'],
    ['旋转作图','把图上的点标清楚','逐个检查旋转中心的字母和对应顶点的下标。','旋转中心漏标C，对应顶点下标不规范','完成图形后，可以按顺序读一遍点名。'],
    ['旋转与全等三角形','图形转动后的位置和面积','由旋转前后全等对应面积相等，按题给面积关系核对结果为3a/2。','订正把O写成C，混淆△ABC与△A1BC，缺少全等依据','先把要比较的两个三角形圈出来，再写依据。'],
  ];
  const nodes=details.map(([name])=>({name,isLeaf:true}));
  const reportId=startReport(service,'test',['known'],nodes);
  const questions=marked.map((q,i)=>({
    number:q.no,verdict:i?'错':'对',original:String(q.original ?? '样例未提供原答全文'),correction:q.correction ?? '无订正',
    answer:String(q.correct ?? '标出中心C并规范标注对应点下标'),verification:details[i][2],
    plainTopic:details[i][1],topic:details[i][0],...(q.cause?{causes:[q.cause],steps:[q.reason ?? '先确定旋转中心O，依据全等关系比较对应面积。',details[i][2]],location:details[i][3],studentTip:details[i][4]}:{}),
  }));
  const pairs=[
    ['两块阴影经中心对称拼成八乘五的长方形，求阴影总面积。','40平方单位'],['两块等面积纸片拼成长十二宽六的矩形，每块面积是多少？','36平方单位'],
    ['沿折痕翻折后点A与点B重合，折痕上一点P到A距离七厘米，求PB。','7厘米'],['翻折使点A落在B上，折痕上点P满足PA=2x+1，PB=11，求x。','5'],
    ['三角形的高为四厘米，底可能为三或七厘米，分别求面积。','6或14平方厘米'],['三角形面积为十二平方厘米，底是三或六厘米，分别求对应的高。','8或4厘米'],
    ['点A在中心O正东方两厘米，把A绕O逆时针旋转九十度，请画图并标出像点。','标出O，在O正北两厘米处标A₁。'],['点B在中心C正北三厘米，绕C顺时针旋转九十度，写出并标记像点位置。','在C正东三厘米处标B₁，并保留中心C。'],
    ['三角形绕点O旋转后与原图形全等，原面积为十八平方厘米，求像的面积并说明理由。','18平方厘米，旋转保持面积。'],['三角形与其旋转后的像互不重叠，两个图形的总面积为三十平方厘米，求原面积。','15平方厘米，两个图形全等且面积相等。'],
  ];
  const exercises=pairs.map(([prompt,answer],i)=>{const q=questions[1+Math.floor(i/2)];return {topic:q.topic,forQuestion:q.number,prompt,answer,source:'自拟'};});
  const record={questions,exercises:exercises.slice(0,2),pending:[]};
  const save=()=>reportTool(service,'save',{reportId,record});
  const render=async audience=>(await reportTool(service,'render',{reportId,audience})).report;
  await assert.rejects(save(),{code:'举一反三不足'});
  record.exercises=exercises;
  const topic=questions[1].topic;
  questions[1].topic='几何';
  await assert.rejects(save(),{code:'知识点无效'});questions[1].topic=topic;
  const tip=questions[1].studentTip;
  questions[1].studentTip=questions[2].studentTip;
  await assert.rejects(save(),{code:'提醒语重复'});questions[1].studentTip=tip;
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
  delete record.exercises[0].questionId;record.exercises[0].source='自拟';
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
  await assert.rejects(panelReviews(service,{...item,approve:true}),{code:'待老师核对'});
  await panelReviews(service,{...item,item:item.pending[0],note:'已重新核对两种情况'});
  await assert.rejects(render('student'),{code:'待整份审核'});
  const [ready]=await panelReviews(service);
  await panelReviews(service,{...ready,approve:true});
  const fresh=startReport(service,'test',['known'],nodes);
  await reportTool(service,'save',{reportId:fresh,record});
  await assert.rejects(reportTool(service,'render',{reportId:fresh,audience:'parent'}),{code:'待整份审核'});
  for(const audience of ['teacher','student','parent']){
    const output=await render(audience);
    const snapshot=new URL('./snapshots/mistakes-'+audience+'.txt',import.meta.url);
    const stable=output.replaceAll(reportId,'[报告号]').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g,'[时间]');
    assert.equal(stable+'\n',(await readFile(snapshot,'utf8')).replace(/\r\n/g,'\n'));
    if(audience==='parent')assert.doesNotMatch(output,/第[0-9]+题/);
    if(audience==='student')assert.ok(output.includes(questions[3].studentTip));
    assert.doesNotMatch(output,/aotian|admin|tiku_weekly_|private-login/);
    if(audience==='student')assert.ok(output.indexOf('练习答案')>output.indexOf(exercises[9].prompt));
    if(audience==='parent')assert.doesNotMatch(output,/验算|△|全等/);
  }
  questions[2].studentTip+='继续加油！';
  await save();
  await assert.rejects(render('parent'),{code:'待老师核对'});
  delete questions[0].verification;
  await assert.rejects(save(),{code:'缺少字段'});
  await assert.rejects(reportTool(service,'save',{reportId:'12345678-0000-4000-8000-123456789abc',record}),{code:'请先匹配学生'});
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {example} from './fixtures/english-feedback.mjs';
import {validateReport,reportTool,startReport,panelReviews} from '../lib/mistake-reports.js';
import {englishHandwriting,analyzeMistakes,mistakeGuide} from '../lib/mistakes.js';
import {annotatedStem} from '../lib/mistake-english-page.js';
const topics=new Set(example().questions.map(q=>q.topic));
const validate=r=>validateReport(r,new Set(),topics);
test('英语学科解析、按文件覆盖规则与照片转写',async t=>{
 const service={requireTeacher:async()=>({host:'https://fixture.test',token:'test'}),assertClassUsable:async()=>({name:'示范班'}),paperIntake:{listClassStudentsRemote:async()=>[]}};
 await assert.rejects(analyzeMistakes(service,{classId:'c'}),{code:'SUBJECT_REQUIRED'});
 await assert.rejects(analyzeMistakes(service,{classId:'c',subject:'physics'}),{code:'SUBJECT_UNSUPPORTED'});
 service.assertClassUsable=async()=>({subject:'英语'});
 const result=await analyzeMistakes(service,{classId:'c'});
 assert.equal(result.subject,'english');assert.match(result.guide,/老师红笔/);assert.match(result.guide,/匹配/);
 const home=await mkdtemp(join(tmpdir(),'en-rules-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const folder=join(home,'.codex/skills/tongcheng-mistake-analysis/subjects');
 await mkdir(folder,{recursive:true});await writeFile(join(folder,'english.md'),'本地英语规则');assert.equal(await mistakeGuide(home,'subjects/english.md'),'本地英语规则');
 t.mock.method(globalThis,'fetch',async(url,req)=>{
   assert.match(url,/\/api\/student\/answer-image$/);assert.equal(req.headers.Authorization,'Bearer test');
   assert.equal(req.body.get('mode'),'handwriting');assert.equal(req.body.get('subject'),'英语');assert.equal(req.body.get('file').type,'image/jpeg');
   return Response.json({success:true,text:'length',model:'fixture'});
 });
 assert.deepEqual(await englishHandwriting(service,{stem:'The ___ of the river',jpeg:'/9j/AA=='}),{text:'length'});
});
test('完整词界、转义、答案及来源校验',()=>{
 const r=example(),q=r.questions.find(q=>q.number==='III-3');
 q.stem='This can flood a house.';q.signals=['is'];assert.throws(()=>validate(r),{code:'SIGNAL_NOT_IN_STEM'});
 q.signals=['house'];delete r.exercises[2].acceptedAnswers;assert.throws(()=>validate(r),{code:'ENGLISH_FIELDS'});
 const m=example();Object.assign(m.exercises[3],{prompt:'Of all our runners, Tom runs ___ (fast).',answer:'fastest',acceptedAnswers:['fastest']});assert.throws(()=>validate(m),{code:'ANSWERS_INCOMPLETE'});
 m.subject='science';assert.throws(()=>validate(m),{code:'SUBJECT_UNSUPPORTED'});
 const copy=example();copy.exercises[0].prompt=copy.questions.find(q=>q.number==='II-4').stem;assert.throws(()=>validate(copy),{code:'COPIED_EXERCISE'});
 const marked=annotatedStem('This is <img> ___4___ (long)（改为感叹句）',['is','<img>']);assert.match(marked,/This <mark>is<\/mark>/);assert.ok(!marked.includes('<img>'));assert.match(marked,/<u>4<\/u>/);
});
test('七道英语错题的审核、三版快照与预演写回',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'en-snapshot-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const service={requireTeacher:async()=>({userId:'test',host:'https://fixture.test',token:'test',profile:{username:'secret-example'}}),assertClassUsable:async()=>{},paperIntake:{store:{userDir:()=>dir}}};
 const id=startReport(service,'test',[],[...topics].map(name=>({name,isLeaf:true})),[],JSON.stringify(['c','s','english']));
 const record=example(),save=()=>reportTool(service,'save',{reportId:id,record});
 record.subject='math';await assert.rejects(save(),{code:'SUBJECT_MISMATCH'});record.subject='english';
 assert.equal((await save()).pendingCount,7);
 const state=async()=>(await panelReviews(service))[0];const panel=async patch=>panelReviews(service,{...(await state()),...patch});
 await assert.rejects(reportTool(service,'render',{reportId:id,audience:'student'}),{code:'待老师核对'});
 for(const item of (await state()).pending){assert.match(item,/红笔/);await panel({item});}
 await panel({approve:true});
 for(const audience of ['teacher','student','parent']){
   const {report}=await reportTool(service,'render',{reportId:id,audience});
   if(audience!=='teacher'){assert.doesNotMatch(report,/aotian|admin|tiku_weekly_|secret-example/);assert.ok(!report.includes(id));}
   if(audience!=='parent')assert.match(report,/这次最该改的一个习惯/);
   if(audience==='student'){assert.equal((report.match(/type="checkbox"/g)||[]).length,15);assert.match(report,/class="box"/);assert.match(report,/词框词性/);assert.match(report,/<b>C[.]<\/b> to watch/);assert.equal(report.match(/class="rewrite"/g).length,4);
     assert.equal(report.match(/class="group"/g).length,6);
     assert.equal(report.match(/class="gap"/g).length,7);
     assert.match(report,/III-2 · 形容词最高级 \/ III-3 · 词性判断/);
     assert.match(report,/danger（名词）/);
     assert.match(report,/配套练习/);assert.equal((report.match(/<article>/g)||[]).length,7);assert.match(report,/<mark>is<\/mark>/);}
   const output=report.replaceAll(id,'[报告号]').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g,'[时间]').replace(/\d{4}-\d\d-\d\d/g,'[日期]')+'\n';
   const path=new URL('./snapshots/english-'+audience+(audience==='teacher'?'.txt':'.html'),import.meta.url);
   if(process.env.UPDATE_MISTAKE_SNAPSHOTS==='1')await writeFile(path,output);
   assert.equal(output,(await readFile(path,'utf8')).replace(/\r\n/g,'\n'));
 }
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,req)=>{const b=JSON.parse(req.body);calls.push(b);return Response.json({wrongBook:{insert:7,update:0},events:7,plan:{},applied:b.confirm});});
 for(const confirm of [false,true])await reportTool(service,'push',{reportId:id,confirm});
 assert.deepEqual(calls.map(c=>c.confirm),[false,true]);
 for(const b of calls){assert.equal(b.subject,'english');assert.equal(b.questions.length,7);for(const q of b.questions){assert.deepEqual(q.images,[]);assert.ok(q.questionType && q.compare && q.signals.length);}}
});
test('按原题型校验选项、词框、逐空归属和提醒',()=>{
  const rejects=(edit,code)=>{
    const r=example();
    edit(r.exercises[0],r.exercises[1],r);
    assert.throws(()=>validate(r),{code});
  };
  rejects(c=>delete c.options,'OPTIONS_REQUIRED');
  rejects(c=>c.options[0].pop(),'ENGLISH_FIELDS');
  rejects(c=>c.blanks[1].acceptedAnswers=['D'],'OPTION_ANSWER');
  rejects((_,b)=>delete b.wordBox,'WORD_BOX_REQUIRED');
  rejects((_,b)=>b.wordBox.pop(),'WORD_BOX_REQUIRED');
  rejects((_,b)=>b.blanks[2].acceptedAnswers=['flows'],'WORD_BOX_ANSWER');
  rejects((_,b)=>b.blanks[2].forQuestion='IV-3','PRACTICE_TYPE');
  rejects((_,b)=>b.blanks[0].forQuestion='III-3','PRACTICE_TYPE');
  rejects((_,b)=>b.passage+=' ___','PASSAGE_GAPS');
  rejects((_,b,r)=>r.questions.at(-1).studentTip='加油，请仔细检查。','TIP_ACTION_REQUIRED');
  rejects((_,b,r)=>r.exercises[2].prompt='We saw a fish in this river.','PRACTICE_TYPE');
  rejects((_,b,r)=>r.exercises[6].prompt='We went to the ___ (park).','PRACTICE_TYPE');
});
test('单项选择支持三、四个选项，拒绝退化成括号给词',()=>{
  const r=example();
  r.questions.find(q=>q.number==='II-4').questionType='单项选择';
  const {topic,source,forQuestion}=r.exercises[0];
  r.exercises.splice(0,1,...['I cannot help ___ at that joke.',"We couldn't help ___ when we saw the clown."].map((prompt,i)=>({
    topic,source,forQuestion,prompt,options:['laugh','laughing','to laugh','laughed'].slice(0,3+i),answer:'B',acceptedAnswers:['B']
  })));
  assert.equal(validate(r).exercises[1].options.length,4);
  r.exercises[0].prompt='I cannot help ___ (laugh) at the joke.';
  assert.throws(()=>validate(r),{code:'PRACTICE_TYPE'});
  delete r.exercises[0].options;
  assert.throws(()=>validate(r),{code:'OPTIONS_REQUIRED'});
});
test('题库题同样校验原卷题型，练习文本按纯文本输出',async()=>{
  const r=example(),c=r.exercises[0];
  delete c.source;
  c.questionId='bank-choice';
  const opts=c.options;
  delete c.options;
  const bank=()=>validateReport(r,new Set([c.questionId]),topics);
  assert.throws(bank,{code:'OPTIONS_REQUIRED'});
  c.options=opts;
  c.options[0][0]='<script>watch</script>';
  r.exercises[1].passage+='<img src=x>';
  const {feedbackHtml}=await import('../lib/mistake-feedback.js');
  const html=feedbackHtml(bank(),'student',s=>s);
  assert.match(html,/&lt;script&gt;watch/);
  assert.doesNotMatch(html,/<script>|<img src=x>/);
});

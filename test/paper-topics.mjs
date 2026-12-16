import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WeeklyService} from '../lib/service.js';
import {PaperIntakeService,PaperIntakeStore} from '../lib/paper-intake.js';
import {createTools} from '../lib/tools.js';
import {buildHomeworkBody} from '../lib/api.js';
import {renderTeacherPage} from '../lib/teacher-page.js';

const classId='schoolclass',studentId='one',dueDate='2099-06-28T09:00:00Z';
const input={commitOnly:true,fromAnsweredPhoto:true,classId,title:'两页练习',subject:'math',
  questions:Array.from({length:13},(_,i)=>({
    originalNo:String(i+1),sourcePage:i<7?1:2,content:'请计算 '+(i+1)+' + 17 的结果',correct_option:String(i+18),
    analysis:'把 17 和 '+(i+1)+' 相加',target_knowledge_id:String(101+i%3),knowledge_points:['知识点'+(i%3)],
    studentAnswer:'手写',photos:['作答区'],images:['https://example.invalid/raw.png'],redPen:'批改',studentName:'测试某'
  }))};
function setup(t){
  const rootDir=mkdtempSync(join(tmpdir(),'paper-topics-'));
  t.after(()=>rmSync(rootDir,{recursive:true,force:true}));
  const db=new Map(), homeworks=[], writes=[], commits=[];
  const deps={
    listClassStudents:async()=>[{id:studentId,full_name:'测试某'},{id:'two',full_name:'测试乙'}],
    listRecentBankQuestions:async()=>[...db.values()],bankRows:async ids=>ids.map(id=>db.get(id)).filter(Boolean),
    coordinateQueueEnabled:async()=>true,listImportCoordinates:async ids=>ids.map(node_id=>({node_id,subject:'数学',grade:'九年级',term:'秋季',track:'school',kg_code:'m9a.'+node_id,taxonomy_version:'v1'})),
    createImportJob:async()=>({id:'job'}),writeImportDrafts:async body=>{writes.push(body);return {data:body.drafts};},
    commitImportJob:async body=>{
      commits.push(body);
      const question_ids=writes.at(-1).drafts.map((q,i)=>{
        const id='real-'+i;
        db.set(id,{...q,id,knowledge_id:q.target_knowledge_id});
        return id;
      });
      return {question_ids};
    },
    createArchiveExam:async()=>assert.fail('unexpected archive'),
    createTargetedHomework:async input=>{homeworks.push(buildHomeworkBody(input));return {homework_id:'hw'+homeworks.length};}
  };
  function start(){
    const paperIntake=new PaperIntakeService({store:new PaperIntakeStore({rootDir}),deps});
    const service=new WeeklyService({paperIntake});
    service.requireTeacher=async()=>({userId:'test',host:'test',token:'fake'});
    service.assertClassUsable=async()=>({name:'九年级上学期数学',schoolId:'class-school'});
    return service;
  }
  return {service:start(),start,db,deps,writes,commits,homeworks};
}
const practice=ns=>ns.flatMap(forQuestion=>[1,2].map(k=>({forQuestion,prompt:'计算 '+forQuestion+' + '+(k+50)})));
async function imported(service,src=input){
  const {draft:{id:draftId}}=await service.paperIngest(src);
  const {previewKey}=await service.paperPreview(draftId);
  return service.paperExecute(draftId,{previewKey,confirm:true,commitOnly:true});
}
test('两页 13 题仅入库，三组各自预演并单生发布，重启不重发',async t=>{
  const {service,start,db,writes,commits,homeworks}=setup(t);
  const tools=createTools(service);
  const call=async(name,args)=>{
    const result=await tools.find(x=>x.name==='tiku_weekly_paper_'+name).execute(args);
    assert.equal(result.ok,true,JSON.stringify(result).slice(0,300));
    return result;
  };
  const {draft}=await call('ingest',input);
  assert.deepEqual([...new Set(draft.questions.map(q=>q.sourcePage))],[1,2]);
  const draftId=draft.id,args={draftId,classId,studentId};
  await call('preflight',{draftId});
  const preview=await call('preview',{draftId});
  assert.equal(preview.summary.recipientCount,0);
  assert.equal(preview.steps.length,1);
  await assert.rejects(service.paperExecute(draftId),{code:'PAPER_CONFIRM'});
  assert.equal(writes.length,0);
  const result=await call('execute',{draftId,previewKey:preview.previewKey,confirm:true,commitOnly:true});
  assert.equal(result.newQuestionCount,13);
  assert.equal(result.homeworkId,null);
  assert.equal(result.examId,null);
  assert.equal((await start().paperExecute(draftId)).idempotent,true);
  assert.equal(commits.length,1);
  assert.deepEqual(commits[0],{job_id:'job',commit_type:'questions',destination:'class-school',publish:false,recommend:false});
  assert.doesNotMatch(JSON.stringify(writes),/测试某|手写|批改|作答区|raw.png/);
  assert.equal(db.size,13);
  for(const q of db.values())assert.equal(q.question_payload.import_coordinate.kg_code,'m9a.'+q.knowledge_id);
  const all=await call('topics',{...args,action:'filter',wrongOnly:false,knowledgeIds:['101','102','103']});
  assert.equal(all.questions.length,13);
  const wrongNumbers=['12','1','5'];
  const plan={...args,action:'preview',dueDate,wrongNumbers,practice:practice(wrongNumbers)};
  const {generatedCount,papers}=await call('topics',plan);
  assert.equal(generatedCount,3);
  assert.equal(homeworks.length,0);
  const act=a=>start().paperBankTool('paper_topics',a);
  const filter=await act({...args,knowledgeIds:['101'],originalNos:['1','2']});
  assert.deepEqual(filter.questions.map(q=>q.originalNo),['1']);
  for(const p of papers){
    assert.equal(p.questionCount,3);
    assert.equal(p.recipientCount,1);
    const send={...args,action:'publish',previewId:p.previewId};
    await assert.rejects(act(send),{code:'TOPIC_CONFIRM'});
    await assert.rejects(act({...send,confirm:true,studentId:'two'}),{code:'TOPIC_CONFIRM'});
    const receipt=await act({...send,confirm:true});
    assert.equal((await act({...send,confirm:true})).homeworkId,receipt.homeworkId);
    const {homework,items}=homeworks.at(-1);
    assert.deepEqual(homework.assigned_to,[studentId]);
    assert.equal(homework.publish_type,'targeted');
    assert.equal(homework.status,'published');
    assert.deepEqual(items.map(i=>i.item_type),['question','prompt','prompt']);
    assert.equal(items[0].question_id,'real-'+(Number(p.items[0].originalNo)-1));
    assert.ok(items.slice(1).every(i=>i.prompt_md&&!i.question_id));
  }
  assert.equal(homeworks.length,3);
  assert.equal(db.size,13);
});
test('拒绝作答图片、批改、模式错配和过期确认',async t=>{
  const {service,writes}=setup(t);
  for(const patch of [{files:[{url:'photo'}],cleanOriginal:true},{commitOnly:false},{title:'姓名：某某'},
    {questions:[{content:'我的答案 12'}]},{questions:[{content:'题干',attachPageImage:true}]}])
    await assert.rejects(service.paperIngest({...input,...patch}),{code:'PAPER_PRIVACY'});
  const {draft:{id:draftId}}=await service.paperIngest(input);
  const {previewKey}=await service.paperPreview(draftId);
  await service.paperUpdateMeta({draftId,title:'更新版'});
  await assert.rejects(service.paperExecute(draftId,{confirm:true,previewKey}),{code:'PAPER_CONFIRM'});
  await assert.rejects(service.paperExecute(draftId,{commitOnly:false}),{code:'PAPER_MODE'});
  assert.equal(writes.length,0);
});
test('复用原题、按原题号排序、已审核报告和题库练习、超时回查',async t=>{
  const {service,db,deps,writes,homeworks}=setup(t);
  db.set('existing',{id:'existing',knowledge_id:'101',content:input.questions[0].content,correct_option:'18'});
  db.set('extra',{id:'extra',knowledge_id:'101',content:'计算 81 + 28'});
  const src=structuredClone(input);
  src.questions[0].reuseQuestionId='existing';
  const r=await imported(service,src);
  assert.equal(r.reusedQuestionCount,1);
  assert.equal(writes[0].drafts.length,12);
  const draftId=r.draft.id, reportId='aaaaaaaa-bbbb-cccc-dddd-000000000011';
  const dir=join(service.paperIntake.store.userDir('test'),'mistakes');
  mkdirSync(dir);
  const nos=['10','1'];
  writeFileSync(join(dir,reportId+'.json'),JSON.stringify({classId,studentId,subject:'math',approvedAt:dueDate,
    questions:nos.map(number=>({number,stem:src.questions[number-1].content,verdict:'错'}))}));
  const act=a=>service.paperBankTool('paper_topics',{draftId,classId,studentId,...a});
  const plan={action:'preview',reportId,dueDate,practice:practice(nos)};
  await assert.rejects(act({...plan,studentId:'two'}),{code:'REPORT_SCOPE'});
  await assert.rejects(act({...plan,practice:[]}),{code:'PRACTICE_COUNT'});
  plan.practice[0]={forQuestion:'10',questionId:'extra'};
  const {papers:[p]}=await act(plan);
  assert.deepEqual(p.items.map(i=>i.originalNo||i.forQuestion),['1','10','1','1','10','10']);
  assert.equal(p.items[0].questionId,'existing');
  assert.equal(p.items[4].questionId,'extra');
  const send={action:'publish',previewId:p.previewId,confirm:true};
  const create=deps.createTargetedHomework;
  deps.createTargetedHomework=async body=>{await create(body);throw Error('timeout');};
  await assert.rejects(act(send),/timeout/);
  deps.findTopicHomework=async()=>[];
  await assert.rejects(act(send),{code:'SEND_UNKNOWN'});
  deps.findTopicHomework=async()=>[{...homeworks[0].homework,id:'found'}];
  assert.equal((await act(send)).homeworkId,'found');
  assert.equal(homeworks.length,1);
});
test('面板可编译且入口存在',()=>{
  const html=renderTeacherPage({host:'test'});
  assert.match(html,/仅入库不发作业/);
  assert.match(html,/确认发布这一卷/);
  new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
});

test('同一导入任务丢失响应后直接取回，不重写草稿；不透露班内姓名',async t=>{
  const {service,start,deps,writes,commits}=setup(t);
  const src=structuredClone(input);
  src.questions[1].content='测试某折纸船共几只？';
  await assert.rejects(imported(service,src),{code:'PAPER_PRIVACY'});
  assert.equal(writes.length,0);
  const {draft:{id:draftId}}=await service.paperIngest(input);
  const {previewKey}=await service.paperPreview(draftId);
  const send=()=>start().paperExecute(draftId,{confirm:true,previewKey});
  const commit=deps.commitImportJob;
  let receipt;
  deps.commitImportJob=async body=>{
    if(receipt){assert.equal(body.job_id,commits[0].job_id);return receipt;}
    receipt=await commit(body);throw Error('lost');
  };
  await assert.rejects(send(),/lost/);
  assert.equal((await send()).questions.length,13);
  assert.equal(writes.length,1);
  assert.equal(commits.length,1);
});

test('可选独立题图仅接受系统永久路径，默认不留图',async t=>{
  const {service,deps,writes}=setup(t);
  deps.imageMetadata=async()=>({ok:true});
  const src=structuredClone(input);
  src.keepImages=true;
  await assert.rejects(service.paperIngest(src),{code:'REVIEW_IMAGE_INVALID'});
  src.questions=src.questions.slice(0,1);
  const url='https://upload.tongchengweilai.com/question-images/example.png';
  src.questions[0].images=[url];
  await imported(service,src);
  assert.deepEqual(writes[0].drafts[0].images,[url]);
});

if(process.env.TC_PAPER_CHROME) test('Chrome 真实面板、内存题库、逐张确认',async t=>{
  const {createServer}=await import('node:http');
  const {execFile}=await import('node:child_process');
  const {promisify}=await import('node:util');
  const {service,homeworks,db}=setup(t);
  const {draft}=await service.paperIngest(input);
  const ui=async()=>{
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const until=async fn=>{for(let i=0;i<300;i++){if(fn())return;await wait(25);}throw Error('等待失败 '+fn+' '+$('banner').textContent);};
    try {
      await until(()=>$('paperOnly').checked);
      switchPane('p0');
      const click=id=>$(id).click();
      let confirmations=0;
      window.confirm=()=>{confirmations++;return true;};
      click('btnPaperPreview');
      await until(()=>$('paperPreviewBox').textContent.includes('接收人数：0'));
      click('btnPaperExecute');
      await until(()=>$('topicStudent').options.length===3);
      $('topicStudent').value='one';
      $('topicDue').value='2099-12-08T18:00';
      click('topicLoad');
      await until(()=>$('topicRows').children.length===13);
      for(const row of Array.from($('topicRows').children).slice(0,3)){
        row.querySelector('input').click();
        row.querySelectorAll('textarea').forEach((el,i)=>{el.value='计算 '+(i+1)+' + 85';});
      }
      click('topicPreview');
      await until(()=>$('topicResults').querySelectorAll('button').length===3);
      for(const btn of $('topicResults').querySelectorAll('button')){
        if(!btn.offsetWidth) throw Error('按钮不可见');
        btn.click();
        await until(()=>btn.textContent.includes('已发送'));
      }
      document.title='PASS-'+confirmations;
    } catch(e){document.title='FAIL-'+e.message;}
  };
  const server=createServer(async(req,res)=>{
    try{
      const path=req.url.split('?')[0].replace('/tiku-weekly/api','');
      if(path==='/'){
        res.setHeader('content-type','text/html;charset=utf-8');
        return res.end(renderTeacherPage({host:'test'}).replace('</body>','<script>('+ui.toString()+')()</script></body>'));
      }
      let s='';for await(const c of req)s+=c;
      const body=JSON.parse(s||'{}');
      const routes={
        '/status':()=>({loggedIn:true,isTeacher:true,session:{}}),'/classes':()=>({classes:[{id:classId,name:'九年级上学期数学'}]}),
        '/my-courses':()=>({courses:[]}),'/paper/draft':()=>service.paperGet(draft.id),
        '/paper/preflight':()=>service.paperBankTool('paper_preflight',body),
        '/paper/preview':()=>service.paperPreview(draft.id),'/paper/execute':()=>service.paperExecute(body.draftId,body),
        '/class-students':()=>service.classStudents(classId),'/paper/topics':()=>service.paperBankTool('paper_topics',body)
      };
      res.end(JSON.stringify(await routes[path]?.()||{}));
    }catch(e){res.writeHead(400);res.end(JSON.stringify({message:e.message}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const profile=mkdtempSync(join(tmpdir(),'topic-browser-'));
  t.after(()=>rmSync(profile,{recursive:true,force:true}));
  const {stdout}=await promisify(execFile)(process.env.TC_PAPER_CHROME,['--headless','--disable-background-networking','--disable-gpu','--no-first-run','--user-data-dir='+profile,'--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{timeout:30000,maxBuffer:3000000});
  assert.equal(stdout.match(/<title>(.*?)<\/title>/)?.[1],'PASS-4');
  assert.equal(db.size,13);
  assert.equal(homeworks.length,3);
});

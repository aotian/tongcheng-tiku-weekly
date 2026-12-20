import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { homeworkItem } from './answer-mode.js';
import { checkSubject } from './publish-target.js';
import { sbBase } from './api.js';
import { requestJson } from './http.js';
import { checkText, digest, stop, committed } from './paper-clean.js';

function read(path) {
  try { return JSON.parse(readFileSync(path,'utf8')); }
  catch (e) { if(e.code!=='ENOENT') throw e; }
}
function save(path, state) {
  const tmp=path+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify(state),{mode:0o600,flag:'wx'});
  renameSync(tmp,path);
}
function reportNumbers(dir,id,d,studentId) {
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) stop('REPORT_ID','报告编号无效');
  const report=read(join(dir,'mistakes',id+'.json'));
  if(!report?.approvedAt || report.classId!==d.classId || report.studentId!==studentId || report.subject!==d.subject)
    stop('REPORT_SCOPE','请选择该学生本班同学科且整份审核通过的报告');
  const compact=s=>String(s).normalize('NFKC').replace(/\s/g,'');
  return report.questions.filter(q=>q.verdict==='错').map(q=>{
    const row=d.questions.find(r=>r.originalNo===String(q.number));
    if(!row || compact(row.content)!==compact(q.stem)) stop('REPORT_SOURCE','报告题号或题干不符，请核实来源卷或手工勾选');
    return row.originalNo;
  });
}
async function bankMap(intake,ctx,ids) {
  const rows=new Map();
  for(let i=0;i<ids.length;i+=100)
    for(const row of await intake.bankRows(ctx,ids.slice(i,i+100))) rows.set(row.id,row);
  if(ids.some(id=>!rows.has(id))) stop('BANK_NOT_FOUND','题目不存在或无权使用');
  return rows;
}
function buildPapers(rows,practice,bank,base,sourceIds) {
  const groups=new Map();
  for(const row of rows) {
    if(!row.wrong || !row.knowledgeId) stop('NOT_WRONG','只能为已挂知识点的错题组卷');
    if(!groups.has(row.knowledgeId)) groups.set(row.knowledgeId,[]);
    groups.get(row.knowledgeId).push(row);
  }
  if(!rows.length || practice.length!==rows.length*2) stop('PRACTICE_COUNT','请为每道选中错题配 2 道练习');
  return [...groups].map(([knowledgeId,originals])=>{
    const items=originals.map(({originalNo,questionId,content})=>({originalNo,questionId,content,itemType:'question'}));
    const used=new Set(sourceIds);
    for(const row of originals) {
      const pair=practice.filter(p=>String(p.forQuestion)===row.originalNo);
      if(pair.length!==2) stop('PRACTICE_COUNT','第 '+row.originalNo+' 题须对应 2 道练习');
      for(const p of pair) {
        const prompt=typeof p.prompt==='string'?p.prompt.trim():'';
        if((p.prompt!=null && typeof p.prompt!=='string') || !!prompt===!!p.questionId) stop('PRACTICE_TYPE','每道练习只填题库 ID 或自拟文本');
        const content=p.questionId?bank.get(p.questionId).content:prompt;
        if(prompt.length>5000) stop('PRACTICE_TYPE','自拟题最多 5000 字');
        if(prompt) {
          checkText(prompt,base.studentName);
          homeworkItem({itemType:'prompt',prompt_md:prompt},items.length);
        }
        const key=p.questionId || digest(prompt.replace(/\s/g,''));
        if(used.has(key) || originals.some(o=>o.content===content)) stop('PRACTICE_REPEAT','练习不能重复或照搬原题');
        used.add(key);
        items.push({forQuestion:row.originalNo,content,...(prompt?{itemType:'prompt',prompt}:{itemType:'question',questionId:p.questionId})});
      }
    }
    const paper={...base,knowledgeId,title:base.title+' · '+originals[0].topic+'专项',items,questionCount:items.length};
    return {...paper,previewId:digest(paper)};
  });
}

// An interrupted POST is reconciled by a stable, teacher-scoped marker. Never blindly replay it.
async function publish(intake,ctx,state,path,a) {
  const p=state.papers.find(x=>x.previewId===a.previewId && x.classId===a.classId && x.studentId===a.studentId && x.draftId===a.draftId);
  if(a.confirm!==true || !p) stop('TOPIC_CONFIRM','请重新预演并逐卷明确确认');
  const done=id=>({homeworkId:id,previewId:p.previewId,recipientCount:1,generatedCount:0,idempotent:true});
  if(p.homeworkId) return done(p.homeworkId);
  const {host,token,userId}=ctx;
  const description='错题专项 · '+digest([userId,p.draftId,p.classId,p.studentId,p.knowledgeId]).slice(0,24);
  if(p.sending) {
    const matches=intake.deps.findTopicHomework?await intake.deps.findTopicHomework(description):
      await requestJson({base:sbBase(host)+'/rest/v1',pathname:'/homework',token,apikey:true,
        params:{select:'id,assigned_to,publish_type,status,title',class_id:'eq.'+p.classId,description:'eq.'+description}});
    const hit=matches?.[0];
    if(matches?.length!==1 || !hit.id || hit.title!==p.title || hit.status!=='published' || hit.publish_type!=='targeted' ||
      hit.assigned_to?.length!==1 || hit.assigned_to[0]!==p.studentId) stop('SEND_UNKNOWN','上次发布结果未确认，请先核对教师端，已阻止重复发送');
    p.homeworkId=hit.id;
    save(path,state);
    return done(hit.id);
  }
  if(a.reconcileOnly) stop('SEND_UNKNOWN','没有待核对的发送记录');
  if(Date.parse(p.dueDate)<=Date.now()) stop('DUE_DATE','请重新设置未来的截止时间');
  const bank=await bankMap(intake,ctx,p.items.map(i=>i.questionId).filter(Boolean));
  for(const item of p.items) if(item.questionId) {
    const q=bank.get(item.questionId);
    if(q.content!==item.content || (item.originalNo && String(q.knowledge_id)!==p.knowledgeId))
      stop('BANK_CHANGED','题库内容已变化，请重新预演');
  }
  const items=p.items.map((i,orderIndex)=>({orderIndex,score:1,isRequired:true,itemType:i.itemType,
    title:i.originalNo?'原题 '+i.originalNo:'对应 '+i.forQuestion+' · 举一反三',
    ...(i.questionId?{questionId:i.questionId}:{prompt_md:i.prompt,response_kinds:['text']})}));
  p.sending=true;
  save(path,state);
  let result;
  try {
    result=await intake.createTargetedHomeworkRemote(host,token,{classId:p.classId,title:p.title,description,
      subject:p.subject,dueDate:p.dueDate,status:'published',publishType:'targeted',assignedTo:[p.studentId],items});
  } catch(e) {
    if([400,401,403,422].includes(e.status)) { p.sending=false; save(path,state); }
    throw e;
  }
  p.homeworkId=result?.homework_id??result?.homework?.id??result?.data?.id??result?.id;
  if(!p.homeworkId) stop('SEND_UNKNOWN','未收到作业编号，请重试核对');
  save(path,state);
  return {...done(p.homeworkId),generatedCount:1,idempotent:false};
}

export async function topicPaper(service,ctx,a) {
  const {userId,host,token}=ctx, {classId,studentId,draftId,action='filter'}=a;
  const intake=service.paperIntake, store=intake.store;
  const d=intake.requireDraft(userId,draftId);
  if(!draftId || d.id!==draftId || !d.commitOnly || d.execution.status!=='done' || classId!==d.classId)
    stop('TOPIC_SOURCE','请指定本班已完成仅入库的来源草稿');
  const dir=store.userDir(userId), folder=join(dir,'topics');
  const path=join(folder,digest([draftId,studentId])+'.json');
  if(store.locks.has(path)) stop('IN_FLIGHT','当前专项卷正在处理');
  store.locks.set(path,true);
  try {
    const cls=await service.assertClassUsable(host,token,userId,classId);
    checkSubject(cls,d.subject);
    const student=(await intake.listClassStudentsRemote(host,token,classId)).find(s=>s.id===studentId);
    if(!studentId || !student) stop('TOPIC_STUDENT','请选择本班唯一的学生');
    const state=read(path)??{papers:[],wrongNumbers:[]};
    if(action==='publish') return await publish(intake,ctx,state,path,a);
    if(!['filter','preview'].includes(action)) stop('TOPIC_ACTION','请选择筛选、预演或单卷发布');
    const {questions,newQuestionCount,reusedQuestionCount}=committed(d,true);
    const counts={newQuestionCount,reusedQuestionCount,generatedCount:0};
    const wrong=(a.reportId?reportNumbers(dir,a.reportId,d,studentId):a.wrongNumbers??state.wrongNumbers).map(String);
    const numbers=a.originalNos?.map(String), ids=a.knowledgeIds?.map(String);
    if([...wrong,...(numbers??[])].some(n=>!questions.some(q=>q.originalNo===n))) stop('TOPIC_NUMBER','原题号不属于来源卷');
    const practice=action==='preview'?a.practice??[]:[];
    const sourceIds=questions.map(q=>q.questionId);
    const bank=await bankMap(intake,ctx,[...sourceIds,...practice.map(p=>p.questionId).filter(Boolean)]);
    const rows=questions.map((q,index)=>{
      const row=bank.get(q.questionId), knowledgeId=String(row.knowledge_id??'');
      return {...q,knowledgeId,topic:String(row.knowledge_points?.[0]||d.questions[index].knowledge_points?.[0]||knowledgeId),content:row.content,wrong:wrong.includes(q.originalNo)};
    }).filter(q=>(!ids?.length||ids.includes(q.knowledgeId)) && (!numbers?.length||numbers.includes(q.originalNo)) &&
      (a.wrongOnly===false||q.wrong)).sort((x,y)=>x.originalNo.localeCompare(y.originalNo,'zh',{numeric:true}));
    if(action==='filter') return {...counts,questions:rows,
      receipts:state.papers.filter(p=>p.homeworkId||p.sending).map(p=>({
        previewId:p.previewId,title:p.title,knowledgeId:p.knowledgeId,homeworkId:p.homeworkId||null,
        status:p.homeworkId?'published':'unknown',recipientCount:1
      }))};
    if(!a.dueDate || !(Date.parse(a.dueDate)>Date.now())) stop('DUE_DATE','请设置未来的截止时间');
    const papers=buildPapers(rows,practice,bank,{draftId,classId,className:cls.name,studentId,studentName:student.full_name,
      subject:d.subject,title:d.title,dueDate:new Date(a.dueDate).toISOString(),recipientCount:1,recipientLabel:'接收人数：1'},sourceIds);
    const retained=state.papers.filter(p=>p.sending||p.homeworkId);
    for(const paper of papers) {
      const prior=retained.find(p=>p.knowledgeId===paper.knowledgeId);
      if(prior && prior.previewId!==paper.previewId) stop('TOPIC_LOCKED','该知识点已发送或待核实，不能重复组卷');
      if(prior) Object.assign(paper,prior);
    }
    mkdirSync(folder,{recursive:true,mode:0o700});
    save(path,{wrongNumbers:wrong,papers:[...retained.filter(p=>!papers.some(x=>x.previewId===p.previewId)),...papers]});
    return {...counts,generatedCount:papers.length,papers};
  } finally { store.locks.delete(path); }
}

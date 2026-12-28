import {bounded} from './mistake-recheck.js';
import {equivalent} from './mistake-equality.js';
import {triage,reviewGroups,confirmGroup,needsFigure,openTask} from './mistake-triage.js';
import {rematch} from './mistake-rematch.js';
import {originals,candidates} from './mistake-originals.js';
import {checkTip,practiceShape,groupedCoverage,teacherPractice} from './mistake-english-practice.js';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { feedbackHtml,parentPng } from './mistake-feedback.js';
import { cropBox,geometry,drawFigure } from './mistake-geometry.js';
import { diagram,bankImages,permanentUrl,pngBytes,uploadReviewImage } from './mistake-media.js';
import { teacherPost } from './paper-bank.js';
import { WeeklyError } from './http.js';

import { requireSubject, englishReasons, englishQuestion, englishExercise, diagnosis, diagnosisLine } from './mistake-english.js';
const causes = ['概念不清','不会转化','审题错误','计算错误','分类遗漏','书写不规范','思路中断'];
const plain = {概念不清:'还没弄清题目中几个量之间的关系',不会转化:'还没想到换一种方法来做',审题错误:'读题时漏看了要求',计算错误:'计算时有一步算错了',分类遗漏:'还有一种情况没考虑到',书写不规范:'标记或步骤写得不够清楚',思路中断:'想到了开头，还需要把后面的步骤接起来'};
const sessions = new WeakMap();
const reject = (code, message) => { throw new WeeklyError(message,{code}); };

function pointNames(nodes) {
  return nodes.filter(node=>node.isLeaf || node.is_leaf || ['knowledge_point','topic'].includes(node.type)).map(node=>node.name);
}

const broad = new Set(['几何','数学','代数','英语','语文','物理','化学','生物','知识点','其他','待确认']);
function topicIssue(q) {
  if(q.topicStatus==='parent') return '第'+q.number+'题知识点待细化：建议『'+q.topicProposal+'』，暂用章节『'+q.topic+'』';
  if(q.topicStatus==='unmatched') return '第'+q.number+'题知识点未在知识树中找到：建议『'+q.topicProposal+'』';
  return null;
}
function finalTopic(q) { return q.resolvedTopic || q.topicProposal || q.topic; }

export function startReport(service,userId,candidates=[],nodes=[],keywords=[],subject=null,existingId=null,history=null) {
  if (!sessions.has(service)) sessions.set(service,new Map());
  const tickets=sessions.get(service);
  if(existingId!==null){
    const ticket=tickets.get(existingId);
    if(!ticket || ticket.userId!==userId || ticket.subject!==subject) reject('报告编号无效','请使用本班该学生的原报告号');
    ticket.history=history;
    rememberTopics(service,userId,existingId,nodes,keywords);
    for(const id of candidates) ticket.candidates.add(id);
    return existingId;
  }
  if(tickets.size>=256) tickets.delete(tickets.keys().next().value);
  const id=randomUUID();
  tickets.set(id,{userId,subject,history,candidates:new Set(candidates),topics:new Set(),nodeIds:new Map(),parents:new Set(),keywords:new Set()});
  rememberTopics(service,userId,id,nodes,keywords);
  return id;
}

export function rememberTopics(service,userId,reportId,nodes,keywords=[]) {
  const ticket=sessions.get(service)?.get(reportId);
  if(ticket?.userId!==userId) reject('报告编号无效','请使用本次匹配返回的报告号');
  for(const name of pointNames(nodes)) if(!broad.has(name)) ticket.topics.add(name);
  for(const n of nodes) {
    if(!ticket.topics.has(n.name) || !pointNames([n]).length || !/^\d+$/.test(String(n.id))) continue;
    if(!ticket.nodeIds.has(n.name)) ticket.nodeIds.set(n.name,new Set());
    ticket.nodeIds.get(n.name).add(String(n.id));
  }
  for(const n of nodes) if(!n.isLeaf && !n.is_leaf && ['chapter','section','unit'].includes(n.type) && !broad.has(n.name)) ticket.parents.add(n.name);
  for(const keyword of keywords) {
    const key=String(keyword ?? '').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
    if(key) ticket.keywords.add(key);
  }
}

function text(value, field) {
  if (typeof value !== 'string' || !value.trim()) reject('缺少字段','请填写'+field);
  return value.trim();
}
function list(value, field, min=0) {
  if (!Array.isArray(value) || value.length < min) reject('缺少字段','请填写'+field);
  return value;
}
function clean(value) {
  return value.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b|(?:tiku_weekly_|paper_|bank_|functions\.|mcp__)[\w-]*|\b(?:aotian|admin\w*|super_admin|student|teacher|parent)\b|(?:账号|帐号|用户名|角色|插件状态|工具名|估算分数|估分|预计得分|预估总分)\s*[：:]?[^，。；\n]*/gi,'').trim();
}

function answerSet(value) {
  return JSON.stringify([...new Set(value.split(/或|、/).map(s=>s.trim()))].sort());
}

export function validateReport(input,candidates = new Set(),topics = new Set(),parents = new Set(),keywords = new Set(),old=null,inputRecheck=false) {
  if(['teacherNote','approvedAt','teacherConfirmation','media','reviews','receipt'].some(k=>Object.hasOwn(input || {},k))) reject('确认仅限面板','教师寄语与审核信息仅限教师面板填写');
  const english=requireSubject(input?.subject)==='english';
  const pending = list(input?.pending,'待核对项数组').map(v=>text(v,'待核对事项'));
  const questions = list(input.questions,'逐题分析',1).map(q=>{
    const row = {};
    for (const key of ['number','verdict','original','correction','answer','verification','plainTopic']) {
      row[key]=text(q?.[key],key);
    }
    row.stem=text(q.stem,'完整题干');
    if(q.asked)row.asked=text(q.asked,'题目所问');
    if(q.answerKey)row.answerKey=text(q.answerKey,'参考答案');
    if(q.crop)row.crop=cropBox(q.crop);
    if(q.images || q.svg)reject('图片来源无效','请提供裁剪框或结构化坐标');
    row.geometry=input.subject==='math' && geometry(q);
    if(q.needsImage===true)row.needsImage=true;
    if(!english&&q.questionType)row.questionType=text(q.questionType,'题型');
    if(english)englishQuestion(q,row,pending);
    row.figures=q.figures ?? (q.figure?[q.figure]:[]);
    if(!Array.isArray(row.figures)||row.figures.length>12)reject('示意图无效','请逐种情况提供结构化示意图');
    for(const f of row.figures)drawFigure(f,row.stem);
    if(row.figures.length && /分情况|两种情况|两种情形/.test(row.stem+' '+row.verification) && row.figures.length<2)reject('示意图不足','请给两种情形各画一张图');
    row.topicStatus=q.topicStatus ?? 'matched';
    if(!['matched','parent','unmatched'].includes(row.topicStatus) || q.resolvedTopic!==undefined) reject('知识点无效','请选择有效状态，最终知识点由面板确认');
    if(row.topicStatus!=='unmatched') {
      row.topic=text(q.topic,'知识点');
      const allowed=row.topicStatus==='matched'?topics:parents;
      if(!allowed.has(row.topic) || broad.has(row.topic)) reject('知识点无效','请选择本报告查到的相应节点');
    } else if(q.topic) reject('知识点无效','未匹配时只填写建议名称');
    if(row.topicStatus!=='matched'){
      row.topicProposal=text(q.topicProposal,'建议知识点');
      if(broad.has(row.topicProposal)) reject('知识点无效','建议名称应具体');
      if(row.topicStatus==='unmatched' && keywords.size<2) reject('TOPIC_NOT_SEARCHED','请用两个不同关键词检索知识树');
      const issue=topicIssue(row);
      pending.push(issue);
      const previous=old?.questions.find(entry=>topicIssue(entry)===issue);
      if(previous?.resolvedTopic) row.resolvedTopic=previous.resolvedTopic;
    } else if(q.topicProposal) reject('知识点无效','已匹配时仅填写具体节点名');
    if (q.teacherConfirmation !== undefined) reject('确认仅限面板','请在教师面板逐项确认');
    if (row.verification.replace(/\s/g,'').length<8 || /^(略|无|同上)[。！.\s]*$/.test(row.verification)) reject('验算不足','请填写至少八个字的具体验算过程');
    if (/第[\d一二三四五六七八九十]+题/.test(row.plainTopic)) reject('知识点需通俗表达','请用家长能懂的话描述内容，去掉题号');
    if (!['对','错','未批改'].includes(row.verdict)) reject('判定无效','判定须为对、错或未批改');
    for (const key of ['type','points','secondaryTopic']) {
      if (q[key] != null) row[key]=text(String(q[key]),key);
    }
    if(q.questionId)row.questionId=text(q.questionId,'题库题号');
    if(q.redAnswer)row.redAnswer=text(q.redAnswer,'可见红笔答案');
    if (q.redMark) row.redMark=text(q.redMark,'可见红笔');
    // Short numerical answers can be compared without interpreting prose or handwriting.
    const numericChoice = /^[+-]?[\d.]+(?:\s*(?:或|、)\s*[+-]?[\d.]+)*$/;
    if (numericChoice.test(row.answer) && numericChoice.test(row.correction) && answerSet(row.answer) !== answerSet(row.correction)) {
      pending.push('第'+row.number+'题的订正与验算答案不一致，请老师核对');
    }
    if(!inputRecheck && !openTask({...q,stem:row.stem}) && row.answerKey && equivalent(q,row.answerKey,row.answer)!==true) pending.push('第'+row.number+'题的参考答案与验算结果不同，请老师核对');
    if (q.conflict) {
      row.conflict='批改、订正或参考答案与验算结果有差异，请老师核对';
      pending.push('第'+row.number+'题：'+row.conflict);
    }
    if (/无法辨认|看不清/.test(Object.values(row).join(' '))) pending.push('第'+row.number+'题有无法辨认的内容');
    if (row.verdict==='错') {
      row.causes=list(q.causes,'错因',1);
      if (english ? !row.causes.every(c=>Object.hasOwn(englishReasons,c)) || new Set(row.causes).size!==row.causes.length : row.causes.length>2 || !row.causes.every(c=>causes.includes(c))) reject('错因无效',english?'请选择英语规则中列出的错因，并去除重复项':'请从规则中选择一至两个错因');
      row.steps=list(q.steps,'分步解法',1).map(s=>text(s,'解法步骤'));
      row.studentTip=text(q.studentTip,'给学生的一句话提醒');
      if (/(?:[0-9０-９一二三四五六七八九十百两]+(?:[.．点]\d+)?|满|零)\s*分(?!之|钟|米|贝)|得分|扣分|看不清|无法辨认/.test(row.studentTip)) reject('提醒需修改','请用完整鼓励句，不含评分或辨认说明');
      if (english) checkTip(row);
      row.location=text(q.location,'具体错误位置');
      row.plainReason=row.causes.map(c=>english?englishReasons[c]:plain[c]).join('，')+'。';
      if(row.steps.some(step=>step.includes(row.location))) reject('错误位置重复','请说明学生实际错在哪一步');
    }
    return row;
  });
  const wrong=questions.filter(q=>q.verdict==='错');
  if(new Set(questions.map(q=>q.number)).size!==questions.length) reject('题号重复','请为每小题提供唯一题号');
  if(new Set(wrong.map(q=>q.studentTip)).size!==wrong.length) reject('提醒语重复','请为每道错题提供针对性提醒');
  const exercises=list(input.exercises,'举一反三数组').map(e=>{
    const row={topic:text(e?.topic,'主知识点'),prompt:text(e.prompt,'练习题干'),answer:english && e.blanks ? '' : text(e.answer,'练习答案')};
    row.forQuestion=text(e.forQuestion,'对应错题号');
    const owner=wrong.find(q=>q.number===row.forQuestion);
    if (!owner || ![finalTopic(owner),owner.topicProposal].includes(row.topic)) reject('练习归属无效','请核对错题号与知识点');
    row.topic=finalTopic(owner);
    if ([...row.prompt.replace(/\s/g,'')].length<10) reject('题干过短','请提供至少十个字符的完整练习');
    if (e.questionId != null && !candidates.has(e.questionId)) reject('题库候选无效','请从本报告的候选中选择题库 ID');
    if (e.source==='自拟') {
      row.source='自拟';
      if(english)englishExercise(e,row,questions);
      else if(e.figure){drawFigure(e.figure,row.prompt);row.figure=e.figure;}
      else if(input.subject==='math' && geometry({...e,topic:owner.topic}) && e.figureFree!==true)reject('练习图缺失','自拟几何题须配图或明确 figureFree');
      else row.figureFree=e.figureFree===true;
    }
    else row.questionId=text(e.questionId,'题库 ID 或自拟标记');
    if (english) practiceShape(e,row,owner,wrong);
    return row;
  });
  for(const question of wrong) {
    if (english && groupedCoverage(question,exercises)) continue;
    const group=exercises.filter(e=>e.forQuestion===question.number);
    if(new Set(group.map(e=>e.prompt)).size<2 || new Set(group.map(e=>e.questionId || e.prompt)).size<2)
      reject('举一反三不足','第'+question.number+'题至少需要两道不同练习题');
    if(group.length>2)reject('练习数量不符','每道错题请选择两道配套练习');
  }
  const metadata=english?{diagnosis:diagnosis(input.diagnosis,wrong)}:{};
  for(const k of ['title','grade','unit','week','subject','praise'])if(input[k])metadata[k]=text(input[k],k);
  if(metadata.praise && !questions.some(q=>q.verdict==='对'))reject('表扬依据不足','本报告没有已判对的题目');
  for(const q of questions){
    const prefix='第'+q.number+'题';
    const same=pending.filter(item=>item.startsWith(prefix) && /冲突|不一致|有差异|验算结果不同/.test(item));
    if(same.length>1){
      const index=pending.indexOf(same[0]);
      for(let i=pending.length-1;i>=0;i--)if(same.includes(pending[i]))pending.splice(i,1);
      pending.splice(index,0,prefix+'的批改、订正或参考答案与验算结果有差异，请老师核对');
    }
  }
  return {...metadata,questions,exercises,pending:[...new Set(pending)]};
}

export function renderReport(record,audience,sanitize=clean) {
  if (!['teacher','student','parent'].includes(audience)) reject('读者无效','请选择报告读者');
  if (audience!=='teacher' && record.pending.some(item=>!record.reviews?.some(r=>r.item===item))) reject('待老师核对','请老师先确认待核对项');
  if(audience!=='teacher' && !record.approvedAt) reject('待整份审核','请老师先在面板审核整份报告');
  const {questions,exercises,pending}=record;
  const wrong=questions.filter(q=>q.verdict==='错');
  if(audience!=='teacher') return feedbackHtml(record,audience,sanitize);
  let lines=[];
  if (audience==='teacher') {
    if(record.diagnosis)lines.push('这次最该改的一个习惯',diagnosisLine(record.diagnosis),record.diagnosis.advice,record.diagnosis.tags.join('　'));
    const count=questions.filter(q=>q.topicStatus==='unmatched').length;
    if(count>questions.length/2) lines.push('知识点匹配偏少，请核对检索关键词');
    if(record.history)lines.push(record.history.complete?'上次讲评：'+record.history.total+' 题，已掌握 '+record.history.mastered+' 题':'上次讲评：历史记录不完整，掌握数待核对');
    lines.push('本次共 '+questions.length+' 小题，已掌握 '+questions.filter(q=>q.verdict==='对').length+'，要订正 '+wrong.length+'，未批改 '+questions.filter(q=>q.verdict==='未批改').length);
    for (const q of questions) lines.push('第'+q.number+'题（'+q.verdict+'）', ...[q.stem,q.questionType,q.signals?.join(' / '),q.compare,q.answerKeySource,q.asked && '题目所问　'+q.asked,q.answerKey && '参考答案　'+q.answerKey,q.type,q.points && '题目分值　'+q.points,q.secondaryTopic,q.conflict].filter(Boolean),'知识点状态　'+(q.topicStatus || 'matched'),'知识点　'+(q.topic || q.topicProposal),...[q.topicProposal && '建议　'+q.topicProposal,q.resolvedTopic && '老师选择　'+q.resolvedTopic].filter(Boolean),'原始作答　'+q.original,'订正作答　'+q.correction,
      ...(q.basis?[q.basis]:[]),...(q.second?['独立验算　'+q.second.answer+' · '+q.second.verification]:[]),...(q.third?['第三次验算　'+q.third.answer+' · '+q.third.verification]:[]),'正确答案　'+q.answer,'验算　'+q.verification,...(q.redMark?['红笔　'+q.redMark]:[]),...(q.causes?['错因　'+q.causes.join('、'),'解法',...q.steps,'错在　'+q.location,...(record.subject==='english'?['提醒　'+q.studentTip]:[])]:[]));
    lines.push('举一反三',...exercises.map(e=>record.subject==='english'?teacherPractice(e):['第'+(e.forQuestion ?? '待补')+'题',e.topic,e.questionId || e.source,e.prompt,e.answer].join('　')),'待核对',...(pending.length?pending.map(item=>{const review=record.reviews?.find(r=>r.item===item);return item+(review?'（已确认）'+review.note:'（待确认）')}):['无']));
  }
  const output=lines.map(line=>clean(String(line)));
  if(audience==='teacher'){
    for(const event of record.audit || []) output.push(event.time+'　'+event.reportId+'　'+clean(event.action));
    output.push('未匹配知识点 '+questions.filter(q=>q.topicStatus==='unmatched').length+' 题');
    if(record.approvedAt) output.push('老师已审核于 '+record.approvedAt);
  }
  if(record.receipt)output.push('档案写入时间 '+record.receipt.time,JSON.stringify(record.receipt.result));
  return output.join('\n');
}

const activeReports=new WeakMap();
async function exclusive(service,key,work){
  if(!activeReports.has(service))activeReports.set(service,new Set());
  const active=activeReports.get(service);
  if(active.has(key))reject('报告处理中','请等当前操作完成后重试');
  active.add(key);
  try{return await work();}finally{active.delete(key);}
}
export async function reportTool(service,action,args,solve){
  return exclusive(service,args.reportId,()=>runReport(service,action,args,solve));
}
async function runReport(service,action,args,solve) {
  const ctx=await service.requireTeacher();
  const {userId,profile,session}=ctx;
  const id=args.reportId;
  if(typeof id!=='string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) reject('报告编号无效','请先匹配学生');
  const dir=join(service.paperIntake.store.userDir(userId),'mistakes');
  const path=join(dir,id+'.json');
  if(action==='save'){
    const ticket=sessions.get(service)?.get(id);
    if(ticket?.userId!==userId) reject('请先匹配学生','请先读取规则并确认学生');

    mkdirSync(dir,{recursive:true,mode:0o700});
    const old=readRecord(path);
    const discipline=JSON.parse(ticket.subject || '[]')[2];
    requireSubject(args.record?.subject);
    if(discipline && discipline!==args.record.subject)reject('SUBJECT_MISMATCH','报告学科与本次匹配不符');
    const record=validateReport(args.record,ticket.candidates,ticket.topics,ticket.parents,ticket.keywords,old,!!solve);
    record.topicNodes=[...ticket.nodeIds].filter(([,ids])=>ids.size===1)
      .map(([name,ids])=>({name,id:[...ids][0]}));
    for(const [i,q] of record.questions.entries()){
      const ids=ticket.nodeIds.get(finalTopic(q));
      const supplied=args.record.questions[i].knowledgeId;
      if(supplied!=null && (q.topicStatus!=='matched' || !ids?.has(String(supplied))))
        reject('知识点无效','知识点编号必须与本报告查到的叶节点名称对应');
      if(q.topicStatus==='matched'||q.resolvedTopic)
        q.knowledgeId=supplied!=null ? String(supplied) : record.topicNodes.find(n=>n.name===finalTopic(q))?.id;
    }
    record.candidateTopics=[...new Set([...ticket.topics,...ticket.parents])];
    const [classId,studentId]=JSON.parse(ticket.subject || '[]');
    Object.assign(record,{classId,studentId,history:ticket.history,teacherName:profile?.full_name,teacherNote:old?.teacherNote});
    const currentContent=createHash('sha256').update(JSON.stringify(args.record)).digest('hex');
    if(old?.savedContent===currentContent)return {ok:true,reportId:id,pendingCount:old.pending.filter(x=>!old.reviews?.some(r=>r.item===x)).length};
    if(old?.receipt)reject('报告已写回','已写回的报告不能再覆盖');
    record.savedContent=currentContent;
    record.reviewRoute=solve?.route;
    record.draftId=args.record.draftId || (!args.record.examId && old?.classId===classId ? old?.draftId : undefined);
    const bank=solve ? await checkBeforeSave(service,ctx,record,{...args.record,draftId:record.draftId},solve) : new Map();
    record.media=await bankImages(service,record.exercises);
    for(const [i,q] of record.questions.entries()){
      const prior=old?.questions.find(x=>x.number===q.number);
      const key='original:'+q.number;
      const choices=bank.get(q.number);
      if(bank.unmatched?.includes(q.number))record.pending.push('第'+q.number+'题：原卷题号或题干未核实');
      if(q.verdict!=='错')delete q.crop;
      if(choices?.length>1 && (record.draftId || q.verdict==='错')){
        q.bankChoices=choices;record.pending.push('第'+q.number+'题：请点选题库子图');
      }
      else if(q.verdict!=='错')continue;
      else if(choices?.length===1){record.media[key]=choices;q.fromPaper=true;}
      else if(!prior?.fromPaper && prior?.stem===q.stem && old.media?.[key] && JSON.stringify(q.crop)===JSON.stringify(prior.requestedCrop)){
        q.requestedCrop=q.crop;q.crop=prior.crop;record.media[key]=old.media[key];
      }
      else if(q.geometry || needsFigure(q) || choices)record.pending.push('第'+q.number+'题原题图待核对');
      if(!q.requestedCrop)q.requestedCrop=q.crop;
      if(q.figures.length)record.media['diagram:'+q.number]=await Promise.all(q.figures.map(f=>diagram(f,q.stem)));
    }
    for(const [i,e] of record.exercises.entries())if(e.figure)record.media['exercise:'+i]=[await diagram(e.figure,e.prompt)];
    const autoTopics=new Set(old?.questions.map(topicIssue));
    record.pending=[...new Set([...(solve?[]:old?.pending || []).filter(p=>!autoTopics.has(p) && !p.endsWith('原题图待核对')),...record.pending])];
    record.audit=old?.audit || [];
    record.reviews=[];
    record.approvedAt=null;
    record.revision=randomUUID();
    if(readRecord(path)?.revision!==old?.revision)reject('记录已更新','请重新查看报告');
    writeRecord(path,record);
    return {ok:true,reportId:id,pendingCount:record.pending.length-record.reviews.length};
  }
  const record=readRecord(path);
  if(!record) reject('报告不可读','请先保存分析草稿');
  if(action==='push'){
    if(record.subject==='it')reject('学科不支持写回','信息科技暂仅支持本机讲评');
    if(!record.approvedAt || record.pending.some(p=>!record.reviews?.some(r=>r.item===p)))reject('待整份审核','请老师审核整份报告');
    if(!record.classId || !record.studentId || !record.subject || !record.title)reject('档案字段缺失','请填写标题、学科并核实班级学生');
    if(args.confirm!==undefined && typeof args.confirm!=='boolean')reject('确认参数无效','confirm 必须是布尔值');
    const confirm=args.confirm===true;
    if(confirm && record.previewRevision!==record.revision)reject('请先预演','请先预演当前审核版本');
    await service.assertClassUsable(ctx.host,ctx.token,userId,record.classId);
    const questions=record.questions.filter(q=>q.verdict==='错').map(q=>({
      number:q.number,topic:finalTopic(q),plainTopic:q.plainTopic,stem:q.stem,studentAnswer:q.original,correctAnswer:q.answer,steps:q.steps,studentTip:q.studentTip,
      ...(q.questionType?{questionType:q.questionType}:{}),
      ...(record.subject==='english'?{signals:q.signals,...(q.compare?{compare:q.compare}:{})}:{}),
      images:['original','diagram'].flatMap(role=>(record.media?.[role+':'+q.number] || []).map(img=>({role,url:permanentUrl(img.url),...(img.caption?{caption:img.caption}:{})})))
    }));
    const payload={reportId:id,confirm,approvedAt:record.approvedAt,classId:record.classId,studentId:record.studentId,subject:record.subject,title:record.title,questions,
      practice:record.exercises.filter(e=>e.questionId).map(({forQuestion,questionId})=>({forQuestion,questionId}))};
    if(readRecord(path)?.revision!==record.revision)reject('记录已更新','请重新预演');
    const result=await teacherPost(ctx,'/api/teach/paper-review',payload);
    if(!result?.wrongBook || !Number.isInteger(result.events) || !result.plan || (confirm && result.applied!==true))reject('档案响应异常','请先预演核对服务端结果');
    const latest=readRecord(path);
    if(latest.revision!==record.revision)reject('记录已更新','请核对服务器回执');
    latest.previewRevision=record.revision;
    if(confirm)latest.receipt={time:new Date().toISOString(),result};
    writeRecord(path,latest);
    return {ok:true,...result};
  }
  if(args.audience!=='teacher' && record.questions.some(q=>!q.stem || !q.plainTopic || (q.verdict==='错' && !q.studentTip))) reject('旧稿需更新','请按新版规则重新分析旧稿');
  const identifiers=[profile?.username,profile?.email,session?.username,session?.email,id].filter(s=>typeof s==='string' && s.trim());
  const sanitize=s=>identifiers.reduce((v,k)=>v.split(k).join(''),clean(s));
  let report=renderReport(record,args.audience,sanitize);
  if(args.audience==='teacher')for(const account of identifiers.filter(k=>k!==id))report=report.split(account).join('');
  if(args.audience!=='teacher'){
    const dirPath=join(dir,id);mkdirSync(dirPath,{recursive:true,mode:0o700});
    const htmlPath=join(dirPath,args.audience+'.html');writeFileSync(htmlPath,report,{mode:0o600});
    const image=args.audience==='parent'?await parentPng(htmlPath,join(dirPath,'parent.png')):{};
    return {ok:true,report,htmlPath,...image};
  }
  return {ok:true,report:report.split('\n').map(line=>line.trimEnd()).join('\n')};
}

function readRecord(path) {
  try { return JSON.parse(readFileSync(path,'utf8')); }
  catch(error){ if(error.code==='ENOENT') return null; throw error; }
}
function writeRecord(path,record) {
  const tmp=path+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'});
  renameSync(tmp,path);
}

export async function panelReviews(service,confirmation){
  return confirmation?exclusive(service,confirmation.reportId,()=>reviewPanel(service,confirmation)):reviewPanel(service);
}
async function reviewPanel(service,confirmation) {
  const ctx=await service.requireTeacher();
  const {userId}=ctx;
  const dir=join(service.paperIntake.store.userDir(userId),'mistakes');
  let files;
  try { files=readdirSync(dir); } catch(error){ if(error.code==='ENOENT' && !confirmation)return [];throw error; }
  const items=[];
  let found=false;
  for(const file of files.filter(name=>/^[a-f0-9-]{36}\.json$/.test(name))){
    const path=join(dir,file);
    const record=readRecord(path);
    const reportId=file.slice(0,-5);
    // Preserve signed-off legacy records. Ignore only obsolete generated requests for correct answers.
    if(!record.approvedAt){
      const obsolete=new Set(record.questions.filter(q=>q.verdict==='对').map(q=>'第'+q.number+'题原题图待核对'));
      record.pending=record.pending.filter(p=>!obsolete.has(p));
    }
    if(confirmation && confirmation.reportId===reportId){
      const {item,revision,note=''}=confirmation;
      if(revision!==(record.revision ?? 'legacy') || record.receipt || (record.approvedAt && !confirmation.edit) || typeof note!=='string') reject('记录已更新','请刷新后核对当前版本');
      const time=new Date().toISOString();
      record.reviews ||= [];
      let action;
      if(confirmation.edit && !['teacherNote','crop','reopen','paper','figure'].includes(confirmation.edit))reject('无效操作','请刷新面板');
      if(['paper','figure'].includes(confirmation.edit)){
        if(!progressByService.has(service))progressByService.set(service,new Map());
        const state=progressByService.get(service);
        const progress=(phase,current,total)=>state.set(userId,{active:true,phase,current,total});
        try{
          const count=await rematch(service,ctx,record,confirmation,progress);
          action='重新核对原卷题图 '+count+' 题';
        }finally{state.delete(userId);}
      }else if(confirmation.edit==='reopen'){
        const q=record.questions.find(q=>q.number===confirmation.number);
        if(!q)reject('题号无效','请刷新报告');
        const issue='第'+q.number+'题：老师要求修改';
        if(!record.pending.includes(issue))record.pending.push(issue);
        record.reviews=record.reviews.filter(r=>r.item!==issue);
        record.approvedAt=null;action=issue;
      }else if(confirmation.edit==='teacherNote'){
        record.teacherNote=note.trim().slice(0,500);record.approvedAt=null;action='修改老师寄语';
      }else if(confirmation.edit==='crop'){
        const q=record.questions.find(q=>q.number===confirmation.number);
        if(!q||q.verdict!=='错')reject('题号无效','请刷新报告');
        const crop=cropBox(confirmation.crop),bytes=pngBytes(confirmation.inline);
        if(crop.w!==bytes.readUInt32BE(16) || crop.h!==bytes.readUInt32BE(20))reject('裁剪尺寸不符','请按原图像素重新裁剪');
        const image=await uploadReviewImage(service,ctx,{role:'original',inline:confirmation.inline});
        delete q.bankChoices;delete q.fromPaper;q.crop=crop;(record.media ||= {})['original:'+q.number]=[image];
        const issue='第'+q.number+'题原题图待核对';
        if(!record.pending.includes(issue))record.pending.push(issue);
        record.reviews=record.reviews.filter(r=>r.item!==issue);
        record.approvedAt=null;action='调整第'+q.number+'题原题图';
      }else if(confirmation.group){
        const target=record.questions.find(q=>q.number===confirmation.number);
        if(target?.needsUpdate && confirmation.update===true){
          const values=confirmation.causes;
          if(!Array.isArray(values)||!values.length||new Set(values).size!==values.length||
            (record.subject==='english'?!values.every(x=>Object.hasOwn(englishReasons,x)):values.length>2||!values.every(x=>causes.includes(x))))reject('错因无效','请重新选择错因');
          target.causes=values;
          target.plainReason=values.map(c=>record.subject==='english'?englishReasons[c]:plain[c]).join('，')+'。';
        }
        confirmGroup(record,{...confirmation,note});
        action='确认：'+(confirmation.number?'第'+confirmation.number+'题':confirmation.group)
          +(confirmation.choice?' · 知识点 '+confirmation.choice:'')
          +(Number.isInteger(confirmation.image)?' · 子图 '+(confirmation.image+1):'');
      }else if(confirmation.approve===true){
        if(record.questions.some(q=>q.needsUpdate))reject('待更新','请先更新解法、错因和错误位置');
        if(record.pending.some(p=>!record.reviews.some(r=>r.item===p))) reject('待老师核对','请先逐项确认');
        for(const [key,images] of Object.entries(record.media || {})){
          if(key.startsWith('diagram:'))for(const [i,img] of images.entries())if(!img.url)images[i]=await uploadReviewImage(service,ctx,img);
        }
        record.approvedAt=time;
        const manual=reviewGroups(record).filter(g=>g.number&&g.reasons.length).length;
        record.approval={time,userId,manual,automatic:record.questions.length-manual};
        action='整份审核通过';

      } else {
        if(record.questions.some(q=>q.first))reject('请按题核对','请使用新版审核页');
        if(!record.pending.includes(item) || record.reviews.some(r=>r.item===item)) reject('事项无效','请刷新后确认待核对项');
        const question=record.questions.find(q=>topicIssue(q)===item);
        if(question && confirmation.choice!==undefined){
          const choice=confirmation.choice;
          if(choice!==question.topicProposal && !record.candidateTopics?.includes(choice)) reject('知识点无效','请从面板候选或建议名称中选择');
          question.resolvedTopic=choice;
          question.knowledgeId=record.topicNodes?.find(n=>n.name===choice)?.id;
          for(const e of record.exercises) if(e.forQuestion===question.number) e.topic=choice;
          action='知识点选择：第'+question.number+'题 '+choice;
        } else {
          if(question && !question.resolvedTopic) reject('待选择知识点','请先保存知识点选择');
          record.reviews.push({item,note:note.trim().slice(0,500)});
          action='确认：'+item;
        }
      }
      if(readRecord(path).revision!==record.revision)reject('记录已更新','请刷新后再审核');
      record.audit ||= [];
      if(!record.approvedAt)delete record.approval;
      record.audit.push({time,reportId,action,userId,...(record.approval || {})});
      record.revision=randomUUID();
      writeRecord(path,record);
      found=true;
    }
    if(!record.receipt) items.push({draftId:record.draftId,papers:candidates(service,userId,record.classId),modelWarning:record.modelWarning,visionBlocked:record.visionBlocked,causeOptions:record.subject==='english'?Object.keys(englishReasons):causes,groups:reviewGroups(record),title:record.title,approval:record.approval,reportId,approvedAt:record.approvedAt,teacherNote:record.teacherNote || '',crops:record.questions.map(q=>({number:q.number,crop:q.crop,preview:record.media?.['original:'+q.number]?.[0]?.inline,diagrams:record.media?.['diagram:'+q.number]?.map(img=>img.inline)})),revision:record.revision ?? 'legacy',detail:renderReport(record,'teacher'),
      topicChoices:Object.fromEntries(record.questions.filter(q=>topicIssue(q)).map(q=>[topicIssue(q),{
        proposal:q.topicProposal,selected:q.resolvedTopic,nodes:record.candidateTopics || []
      }])),pending:record.pending.filter(p=>!record.reviews?.some(r=>r.item===p))});
  }
  if(confirmation && !found)reject('报告不可读','请刷新报告列表');
  return items;
}

const progressByService=new WeakMap();
export async function reviewProgress(service){
  const {userId}=await service.requireTeacher();
  return progressByService.get(service)?.get(userId) || {active:false};
}
async function checkBeforeSave(service,ctx,record,input,solve){
  if(!progressByService.has(service))progressByService.set(service,new Map());
  const state=progressByService.get(service);
  const signal=AbortSignal.timeout(180000);
  const progress=(phase,current,total)=>state.set(ctx.userId,{active:true,phase,current,total});
  progress('images',0,record.questions.length);
  try{
    const lookup=AbortSignal.timeout(30000);
    const bank=await bounded(()=>originals(service,ctx,record,input,lookup),lookup).catch(()=>new Map());
    await triage(record,input,solve,{bank,signal,progress});
    return bank;
  }finally{state.delete(ctx.userId);}
}

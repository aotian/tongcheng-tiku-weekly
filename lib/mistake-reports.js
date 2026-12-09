import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { WeeklyError } from './http.js';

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

export function startReport(service,userId,candidates=[],nodes=[],keywords=[],subject=null,existingId=null) {
  if (!sessions.has(service)) sessions.set(service,new Map());
  const tickets=sessions.get(service);
  if(existingId!==null){
    const ticket=tickets.get(existingId);
    if(!ticket || ticket.userId!==userId || ticket.subject!==subject) reject('报告编号无效','请使用本班该学生的原报告号');
    rememberTopics(service,userId,existingId,nodes,keywords);
    for(const id of candidates) ticket.candidates.add(id);
    return existingId;
  }
  if(tickets.size>=256) tickets.delete(tickets.keys().next().value);
  const id=randomUUID();
  tickets.set(id,{userId,subject,candidates:new Set(candidates),topics:new Set(),parents:new Set(),keywords:new Set()});
  rememberTopics(service,userId,id,nodes,keywords);
  return id;
}

export function rememberTopics(service,userId,reportId,nodes,keywords=[]) {
  const ticket=sessions.get(service)?.get(reportId);
  if(ticket?.userId!==userId) reject('报告编号无效','请使用本次匹配返回的报告号');
  for(const name of pointNames(nodes)) if(!broad.has(name)) ticket.topics.add(name);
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

export function validateReport(input,candidates = new Set(),topics = new Set(),parents = new Set(),keywords = new Set(),old=null) {
  const pending = list(input?.pending,'待核对项数组').map(v=>text(v,'待核对事项'));
  const questions = list(input.questions,'逐题分析',1).map(q=>{
    const row = {};
    for (const key of ['number','verdict','original','correction','answer','verification','plainTopic']) {
      row[key]=text(q?.[key],key);
    }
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
    if (q.redMark) row.redMark=text(q.redMark,'可见红笔');
    // Short numerical answers can be compared without interpreting prose or handwriting.
    const numericChoice = /^[+-]?[\d.]+(?:\s*(?:或|、)\s*[+-]?[\d.]+)*$/;
    if (numericChoice.test(row.answer) && numericChoice.test(row.correction) && answerSet(row.answer) !== answerSet(row.correction)) {
      pending.push('第'+row.number+'题的订正与验算答案不一致，请老师核对');
    }
    if (q.conflict) {
      row.conflict=text(q.conflict,'冲突说明');
      pending.push('第'+row.number+'题：'+row.conflict);
    }
    if (/无法辨认|看不清/.test(Object.values(row).join(' '))) pending.push('第'+row.number+'题有无法辨认的内容');
    if (row.verdict==='错') {
      row.causes=list(q.causes,'错因',1);
      if (row.causes.length>2 || !row.causes.every(c=>causes.includes(c))) reject('错因无效','请从规则中选择一至两个错因');
      row.steps=list(q.steps,'分步解法',1).map(s=>text(s,'解法步骤'));
      row.studentTip=text(q.studentTip,'给学生的一句话提醒');
      if (/(?:[0-9０-９一二三四五六七八九十百两]+(?:[.．点]\d+)?|满|零)\s*分(?!之|钟|米|贝)|得分|扣分|看不清|无法辨认/.test(row.studentTip)) reject('提醒需修改','请用完整鼓励句，不含评分或辨认说明');
      row.location=text(q.location,'具体错误位置');
      if(row.steps.some(step=>step.includes(row.location))) reject('错误位置重复','请说明学生实际错在哪一步');
    }
    return row;
  });
  const wrong=questions.filter(q=>q.verdict==='错');
  if(new Set(questions.map(q=>q.number)).size!==questions.length) reject('题号重复','请为每小题提供唯一题号');
  if(new Set(wrong.map(q=>q.studentTip)).size!==wrong.length) reject('提醒语重复','请为每道错题提供针对性提醒');
  const exercises=list(input.exercises,'举一反三数组').map(e=>{
    const row={topic:text(e?.topic,'主知识点'),prompt:text(e.prompt,'练习题干'),answer:text(e.answer,'练习答案')};
    row.forQuestion=text(e.forQuestion,'对应错题号');
    const owner=wrong.find(q=>q.number===row.forQuestion);
    if (!owner || ![finalTopic(owner),owner.topicProposal].includes(row.topic)) reject('练习归属无效','请核对错题号与知识点');
    row.topic=finalTopic(owner);
    if ([...row.prompt.replace(/\s/g,'')].length<10) reject('题干过短','请提供至少十个字符的完整练习');
    if (e.questionId != null && !candidates.has(e.questionId)) reject('题库候选无效','请从本报告的候选中选择题库 ID');
    if (e.source==='自拟') row.source='自拟';
    else row.questionId=text(e.questionId,'题库 ID 或自拟标记');
    return row;
  });
  for(const question of wrong) {
    const group=exercises.filter(e=>e.forQuestion===question.number);
    if(new Set(group.map(e=>e.prompt)).size<2 || new Set(group.map(e=>e.questionId || e.prompt)).size<2)
      reject('举一反三不足','第'+question.number+'题至少需要两道不同练习题');
  }
  return {questions,exercises,pending:[...new Set(pending)]};
}

export function renderReport(record,audience) {
  if (!['teacher','student','parent'].includes(audience)) reject('读者无效','请选择报告读者');
  if (audience!=='teacher' && record.pending.some(item=>!record.reviews?.some(r=>r.item===item))) reject('待老师核对','请老师先确认待核对项');
  if(audience!=='teacher' && !record.approvedAt) reject('待整份审核','请老师先在面板审核整份报告');
  const {questions,exercises,pending}=record;
  const wrong=questions.filter(q=>q.verdict==='错');
  let lines=[];
  if (audience==='teacher') {
    const count=questions.filter(q=>q.topicStatus==='unmatched').length;
    if(count>questions.length/2) lines.push('知识点匹配偏少，请核对检索关键词');
    for (const q of questions) lines.push('第'+q.number+'题（'+q.verdict+'）', ...[q.type,q.points && '题目分值　'+q.points,q.secondaryTopic,q.conflict].filter(Boolean),'知识点状态　'+(q.topicStatus || 'matched'),'知识点　'+(q.topic || q.topicProposal),...[q.topicProposal && '建议　'+q.topicProposal,q.resolvedTopic && '老师选择　'+q.resolvedTopic].filter(Boolean),'原始作答　'+q.original,'订正作答　'+q.correction,
      '正确答案　'+q.answer,'验算　'+q.verification,...(q.redMark?['红笔　'+q.redMark]:[]),...(q.causes?['错因　'+q.causes.join('、'),'解法',...q.steps,'错在　'+q.location]:[]));
    lines.push('举一反三',...exercises.map(e=>['第'+(e.forQuestion ?? '待补')+'题',e.topic,e.questionId || e.source,e.prompt,e.answer].join('　')),'待核对',...(pending.length?pending.map(item=>{const review=record.reviews?.find(r=>r.item===item);return item+(review?'（已确认）'+review.note:'（待确认）')}):['无']));
  } else if (audience==='student') {
    lines.push('跟着步骤试一试',...wrong.flatMap(q=>['第'+q.number+'题　'+finalTopic(q),...q.steps,'正确答案　'+q.answer,'提醒　'+q.studentTip]),
      '举一反三',...exercises.map((e,i)=>(i+1)+'. '+e.prompt),'练习答案',...exercises.map((e,i)=>(i+1)+'. '+e.answer));
  } else {
    const mastered=[...new Set(questions.filter(q=>q.verdict==='对').map(q=>q.plainTopic))];
    const focus=[...new Set(wrong.map(q=>q.plainTopic+'：'+q.causes.map(c=>plain[c]).join('，')+'。'))];
    lines.push('已掌握　'+(mastered.join('、') || '本次暂无确认项'),'需要加强',...(focus.length?focus:['保持检查习惯']),
      '本周练习　共'+exercises.length+'题。'+(exercises.length?'先回顾错题，再分次练习，周末独立复习。':'周末回顾本次作业。'));
  }
  const output=lines.map(line=>clean(String(line)));
  if(audience==='teacher'){
    for(const event of record.audit || []) output.push(event.time+'　'+event.reportId+'　'+clean(event.action));
    output.push('未匹配知识点 '+questions.filter(q=>q.topicStatus==='unmatched').length+' 题');
    if(record.approvedAt) output.push('老师已审核于 '+record.approvedAt);
  }
  return output.join('\n');
}

export async function reportTool(service,action,args) {
  const {userId,profile,session}=await service.requireTeacher();
  const id=args.reportId;
  if(typeof id!=='string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) reject('报告编号无效','请先匹配学生');
  const dir=join(service.paperIntake.store.userDir(userId),'mistakes');
  const path=join(dir,id+'.json');
  if(action==='save'){
    const ticket=sessions.get(service)?.get(id);
    if(ticket?.userId!==userId) reject('请先匹配学生','请先读取规则并确认学生');

    mkdirSync(dir,{recursive:true,mode:0o700});
    const old=readRecord(path);
    const record=validateReport(args.record,ticket.candidates,ticket.topics,ticket.parents,ticket.keywords,old);
    record.candidateTopics=[...new Set([...ticket.topics,...ticket.parents])];
    const previousTopics=new Set(old?.questions.map(topicIssue));
    record.pending=[...new Set([...(old?.pending || []).filter(item=>!previousTopics.has(item)),...record.pending])];
    const unchanged=JSON.stringify(record.questions)===JSON.stringify(old?.questions) && JSON.stringify(record.exercises)===JSON.stringify(old?.exercises);
    record.audit=old?.audit || [];
    record.approvedAt=unchanged && JSON.stringify(record.pending)===JSON.stringify(old?.pending) ? old?.approvedAt : null;
    record.reviews=unchanged ? old?.reviews || [] : [];
    record.revision=randomUUID();
    writeRecord(path,record);
    return {ok:true,reportId:id,pendingCount:record.pending.length-record.reviews.length};
  }
  const record=readRecord(path);
  if(!record) reject('报告不可读','请先保存分析草稿');
  if(args.audience!=='teacher' && record.questions.some(q=>!q.plainTopic || (q.verdict==='错' && !q.studentTip))) reject('旧稿需更新','请按新版规则重新分析旧稿');
  let report=renderReport(record,args.audience);
  for (const account of [profile?.username,profile?.email,session?.username,session?.email]) {
    if (typeof account==='string' && account.trim()) report=report.split(account).join('');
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

export async function panelReviews(service,confirmation) {
  const {userId}=await service.requireTeacher();
  const dir=join(service.paperIntake.store.userDir(userId),'mistakes');
  let files;
  try { files=readdirSync(dir); } catch(error){ if(error.code==='ENOENT' && !confirmation)return [];throw error; }
  const items=[];
  let found=false;
  for(const file of files.filter(name=>/^[a-f0-9-]{36}\.json$/.test(name))){
    const path=join(dir,file);
    const record=readRecord(path);
    const reportId=file.slice(0,-5);
    if(confirmation && confirmation.reportId===reportId){
      const {item,revision,note=''}=confirmation;
      if(revision!==(record.revision ?? 'legacy') || record.approvedAt || typeof note!=='string') reject('记录已更新','请刷新后核对当前版本');
      const time=new Date().toISOString();
      record.reviews ||= [];
      let action;
      if(confirmation.approve===true){
        if(record.pending.some(p=>!record.reviews.some(r=>r.item===p))) reject('待老师核对','请先逐项确认');
        record.approvedAt=time;
        action='整份审核通过';
      } else {
        if(!record.pending.includes(item) || record.reviews.some(r=>r.item===item)) reject('事项无效','请刷新后确认待核对项');
        const question=record.questions.find(q=>topicIssue(q)===item);
        if(question && confirmation.choice!==undefined){
          const choice=confirmation.choice;
          if(choice!==question.topicProposal && !record.candidateTopics?.includes(choice)) reject('知识点无效','请从面板候选或建议名称中选择');
          question.resolvedTopic=choice;
          for(const e of record.exercises) if(e.forQuestion===question.number) e.topic=choice;
          action='知识点选择：第'+question.number+'题 '+choice;
        } else {
          if(question && !question.resolvedTopic) reject('待选择知识点','请先保存知识点选择');
          record.reviews.push({item,note:note.trim().slice(0,500)});
          action='确认：'+item;
        }
      }
      record.audit ||= [];
      record.audit.push({time,reportId,action});
      record.revision=randomUUID();
      writeRecord(path,record);
      found=true;
    }
    if(!record.approvedAt) items.push({reportId,revision:record.revision ?? 'legacy',detail:renderReport(record,'teacher'),
      topicChoices:Object.fromEntries(record.questions.filter(q=>topicIssue(q)).map(q=>[topicIssue(q),{
        proposal:q.topicProposal,selected:q.resolvedTopic,nodes:record.candidateTopics || []
      }])),pending:record.pending.filter(p=>!record.reviews?.some(r=>r.item===p))});
  }
  if(confirmation && !found)reject('报告不可读','请刷新报告列表');
  return items;
}

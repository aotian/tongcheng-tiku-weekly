import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { WeeklyError } from './http.js';

const causes = ['概念不清','不会转化','审题错误','计算错误','分类遗漏','书写不规范','思路中断'];
const plain = {概念不清:'理解题意和数量关系',不会转化:'尝试换一种方法',审题错误:'读全题目要求',计算错误:'算完再检查',分类遗漏:'逐种情况检查',书写不规范:'写清标记和步骤',思路中断:'把想法写完整'};
const sessions = new WeakMap();
const reject = (code, message) => { throw new WeeklyError(message,{code}); };

export function startReport(service, userId) {
  if (!sessions.has(service)) sessions.set(service,new Map());
  const tickets = sessions.get(service);
  if (tickets.size >= 256) tickets.delete(tickets.keys().next().value);
  const id = randomUUID();
  tickets.set(id,userId);
  return id;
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

export function validateReport(input) {
  const pending = list(input?.pending,'待核对项数组').map(v=>text(v,'待核对事项'));
  const questions = list(input.questions,'逐题分析',1).map(q=>{
    const row = {};
    for (const key of ['number','verdict','original','correction','answer','verification','topic']) {
      row[key]=text(q?.[key],key);
    }
    if (!['对','错','未批改'].includes(row.verdict)) reject('判定无效','判定须为对、错或未批改');
    for (const key of ['type','points','secondaryTopic','teacherConfirmation']) {
      if (q[key] != null) row[key]=text(String(q[key]),key);
    }
    if (q.redMark) row.redMark=text(q.redMark,'可见红笔');
    // Short numerical answers can be compared without interpreting prose or handwriting.
    const numericChoice = /^[+-]?[\d.]+(?:\s*(?:或|、)\s*[+-]?[\d.]+)*$/;
    if (numericChoice.test(row.answer) && numericChoice.test(row.correction) && row.answer !== row.correction && !row.teacherConfirmation) {
      pending.push('第'+row.number+'题的订正与验算答案不一致，请老师核对');
    }
    if (q.conflict) {
      row.conflict=text(q.conflict,'冲突说明');
      if (!row.teacherConfirmation) pending.push('第'+row.number+'题：'+row.conflict);
    }
    if (!row.teacherConfirmation && /无法辨认|看不清/.test(Object.values(row).join(' '))) pending.push('第'+row.number+'题有无法辨认的内容');
    if (row.verdict==='错') {
      row.causes=list(q.causes,'错因',1);
      if (row.causes.length>2 || !row.causes.every(c=>causes.includes(c))) reject('错因无效','请从规则中选择一至两个错因');
      row.steps=list(q.steps,'分步解法',1).map(s=>text(s,'解法步骤'));
      row.location=text(q.location,'具体错误位置');
    }
    return row;
  });
  const exercises=list(input.exercises,'举一反三数组').map(e=>{
    const row={topic:text(e?.topic,'主知识点'),prompt:text(e.prompt,'练习题干'),answer:text(e.answer,'练习答案')};
    if (e.source==='自拟') row.source='自拟';
    else row.questionId=text(e.questionId,'题库 ID 或自拟标记');
    return row;
  });
  for(const topic of new Set(questions.filter(q=>q.verdict==='错').map(q=>q.topic))) {
    const group=exercises.filter(e=>e.topic===topic);
    if(new Set(group.map(e=>e.prompt)).size<2 || new Set(group.map(e=>e.questionId || e.prompt)).size<2)
      reject('举一反三不足',topic+'至少需要两道不同练习题');
  }
  return {questions,exercises,pending:[...new Set(pending)]};
}

export function renderReport(record,audience) {
  if (!['teacher','student','parent'].includes(audience)) reject('读者无效','请选择报告读者');
  if (audience!=='teacher' && record.pending.length) reject('待老师核对','请老师先确认待核对项');
  const {questions,exercises,pending}=record;
  const wrong=questions.filter(q=>q.verdict==='错');
  let lines=[];
  if (audience==='teacher') {
    for (const q of questions) lines.push('第'+q.number+'题（'+q.verdict+'）', ...[q.type,q.points && '题目分值　'+q.points,q.secondaryTopic,q.conflict,q.teacherConfirmation].filter(Boolean),'知识点　'+q.topic,'原始作答　'+q.original,'订正作答　'+q.correction,
      '正确答案　'+q.answer,'验算　'+q.verification,...(q.redMark?['红笔　'+q.redMark]:[]),...(q.causes?[q.causes.join('、'),...q.steps,q.location]:[]));
    lines.push('举一反三',...exercises.map(e=>[e.topic,e.questionId || e.source,e.prompt,e.answer].join('　')),'待核对',...(pending.length?pending:['无']));
  } else if (audience==='student') {
    lines.push('跟着步骤试一试',...wrong.flatMap(q=>['第'+q.number+'题　'+q.topic,...q.steps,'正确答案　'+q.answer,'提醒　'+q.location]),
      '举一反三',...exercises.map((e,i)=>(i+1)+'. '+e.prompt),'练习答案',...exercises.map((e,i)=>(i+1)+'. '+e.answer));
  } else {
    const mastered=questions.filter(q=>q.verdict==='对').map(q=>q.topic==='周期规律'?'能找出重复出现的规律':'能独立完成第'+q.number+'题').slice(0,6);
    const focus=[...new Set(wrong.flatMap(q=>q.causes.map(c=>plain[c])))].slice(0,3);
    lines.push('已掌握　'+(mastered.length?mastered.join('、'):'本次暂无确认项'),
      '本周重点　'+(focus.join('、') || '保持检查习惯'),
      exercises.length?'本周安排　先回顾错题，分两次完成配套练习，周末独立重做并说说解题思路。':'本周安排　周末独立回顾本次作业。');
  }
  return lines.map(line=>clean(String(line))).map(line=>audience==='student'?line.replace(/看不清|无法辨认|\d+(?:\.\d+)?\s*分(?!钟|之)/g,''):line).join('\n');
}

export async function reportTool(service,action,args) {
  const {userId,profile,session}=await service.requireTeacher();
  const id=args.reportId;
  if(typeof id!=='string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) reject('报告编号无效','请先匹配学生');
  const dir=join(service.paperIntake.store.userDir(userId),'mistakes');
  const path=join(dir,id+'.json');
  if(action==='save'){
    if(sessions.get(service)?.get(id)!==userId) reject('请先匹配学生','请先读取规则并确认学生');
    const record=validateReport(args.record);
    await mkdir(dir,{recursive:true,mode:0o700});
    const tmp=path+'.'+randomUUID();
    await writeFile(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'});
    await rename(tmp,path);
    return {ok:true,reportId:id,pendingCount:record.pending.length};
  }
  let record;
  try {record=JSON.parse(await readFile(path,'utf8'))} catch {reject('报告不可读','请先保存分析草稿')}
  let report=renderReport(record,args.audience);
  for (const account of [profile?.username,profile?.email,session?.username,session?.email]) {
    if (typeof account==='string' && account.trim()) report=report.split(account).join('');
  }
  return {ok:true,report};
}

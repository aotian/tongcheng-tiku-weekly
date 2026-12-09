import { startReport } from './mistake-reports.js';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { matchStudentsByName } from './paper-intake.js';
import { requestJson, WeeklyError } from './http.js';
import { sbBase } from './api.js';

export async function mistakeGuide(home = homedir()) {
  try {
    return await readFile(join(home, '.codex/skills/tongcheng-mistake-analysis/SKILL.md'), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw Error('无法读取本机错题分析规则');
    return readFile(new URL('../assets/mistakes/SKILL.md', import.meta.url), 'utf8');
  }
}

export async function analyzeMistakes(service, args) {
  const {classId, studentName, studentId, keywords = [], knowledgeIds = [], limit = 6} = args;
  if (!classId || !Number.isInteger(limit) || limit < 1 || limit > 50 ||
      ![keywords, knowledgeIds].every(a => Array.isArray(a) && a.every(s => typeof s === 'string' && s.trim())) ||
      knowledgeIds.some(id => !/^\d+$/.test(id)) ||
      Object.keys(args).some(k => !['classId','studentName','studentId','keywords','knowledgeIds','limit','reportId'].includes(k))) {
    throw new WeeklyError('请提供班级、有效的知识点参数及 1 至 50 的题数，仅支持文本标识', {code:'INVALID_MISTAKE_ARGS'});
  }
  const {host, token, userId} = await service.requireTeacher();
  await service.assertClassUsable(host, token, userId, classId);
  const roster = await service.paperIntake.listClassStudentsRemote(host, token, classId);
  const students = roster.map(({id,full_name}) => ({id,full_name}));
  const student = studentId ? students.find(s => s.id === studentId) : null;
  const match = studentId ? {status:student ? 'matched' : 'unmatched', selected:student ?? null,
    candidates:student ? [student] : students} : matchStudentsByName(students, studentName);
  const result = {guide:await mistakeGuide(), match, topics:[], completedQuestionIds:[]};
  if (!match.selected) return result;
  const read = (table, params) => requestJson({base:sbBase(host)+'/rest/v1', pathname:'/'+table, token, apikey:true, params});
  try {
    // Item-level evidence only. Never fetch answers, attachments or grading comments.
    const rows = await read('homework_ai_suggestions', {
      select:'homework_items!inner(question_id),homework_attempts!inner(student_id),homework!inner(class_id)',
      'homework_attempts.student_id':'eq.'+match.selected.id,'homework.class_id':'eq.'+classId,status:'eq.ok',limit:500,
    });
    result.completedQuestionIds = [...new Set(rows.map(row => row.homework_items?.question_id).filter(Boolean))];
    result.historyStatus = '仅含可见的逐题批改记录，最多500条';
  } catch {
    result.historyStatus = '作答记录读取失败，请老师确认排重';
  }
  const topics = new Map();
  for (const keyword of keywords) {
    const {nodes} = await service.knowledgeNodes({keyword,limit:50});
    topics.set(keyword,{keyword,nodes});
  }
  for (const id of new Set(knowledgeIds)) {
    const [node] = await read('knowledge_tree',{id:'eq.'+id,select:'id,name,type,is_leaf'});
    topics.set('id:'+id,{knowledgeId:id,keyword:node?.name,nodes:node?[node]:[]});
  }
  for (const topic of topics.values()) {
    const args = topic.knowledgeId ? {category:topic.keyword} : {keyword:topic.keyword};
    const {questions} = topic.keyword ? await service.paperBankTool('bank_search',{...args,limit:50}) : {questions:[]};
    result.topics.push({...topic,questions:questions.filter(q => !result.completedQuestionIds.includes(q.id) &&
      (!topic.knowledgeId || String(q.knowledge_id) === topic.knowledgeId)).slice(0,limit).map(q => ({
        questionId:q.id,summary:String(q.content ?? '').slice(0,200),knowledgeId:q.knowledge_id,knowledgePoint:q.knowledge_point,
      }))});
  }
  result.reportId=startReport(service,userId,result.topics.flatMap(t=>t.questions.map(q=>q.questionId)),result.topics.flatMap(t=>t.nodes),keywords,JSON.stringify([classId,match.selected.id]),args.reportId);
  return result;
}

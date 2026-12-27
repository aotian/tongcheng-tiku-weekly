import { subjectFor } from './mistake-english.js';
import { startReport } from './mistake-reports.js';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { matchStudentsByName, postMultipart } from './paper-intake.js';
import { DEFAULT_HOSTS, requestJson, WeeklyError } from './http.js';
import { teacherPost } from './paper-bank.js';
import { sbBase } from './api.js';

export async function mistakeGuide(home = homedir(), file = 'SKILL.md') {
  try {
    return await readFile(join(home, '.codex/skills/tongcheng-mistake-analysis', file), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw Error('无法读取本机错题分析规则');
    return readFile(new URL('../assets/mistakes/'+file, import.meta.url), 'utf8');
  }
}

export async function analyzeMistakes(service, args) {
  const {classId, studentName, studentId, keywords = [], knowledgeIds = [], limit = 6} = args;
  if (!classId || !Number.isInteger(limit) || limit < 1 || limit > 50 ||
      ![keywords, knowledgeIds].every(a => Array.isArray(a) && a.every(s => typeof s === 'string' && s.trim())) ||
      knowledgeIds.some(id => !/^\d+$/.test(id)) ||
      Object.keys(args).some(k => !['subject','classId','studentName','studentId','keywords','knowledgeIds','limit','reportId'].includes(k))) {
    throw new WeeklyError('请提供班级、有效的知识点参数及 1 至 50 的题数，仅支持文本标识', {code:'INVALID_MISTAKE_ARGS'});
  }
  const {host, token, userId} = await service.requireTeacher();
  const cls=await service.assertClassUsable(host, token, userId, classId);
  const subject=subjectFor(args.subject,cls);
  const shortWords=subject==='it'?/循环|变量|顺序|分支|枚举|算法|数组|编码/g:subject==='english'?/最高级|动名词|感叹句|构词法|主谓一致|固定搭配|Neither nor/gi:/旋转|翻折|折叠|对称|周长|面积|方程|周期|分类|作图|比例|全等|垂直|函数/g;
  const roster = await service.paperIntake.listClassStudentsRemote(host, token, classId);
  const students = roster.map(({id,full_name}) => ({id,full_name}));
  const student = studentId ? students.find(s => s.id === studentId) : null;
  const match = studentId ? {status:student ? 'matched' : 'unmatched', selected:student ?? null,
    candidates:student ? [student] : students} : matchStudentsByName(students, studentName);
  const general=await mistakeGuide(), subjectGuide=await mistakeGuide(undefined,'subjects/'+subject+'.md');
  const result = {subject,commonGuide:general,guide:general+'\n\n'+subjectGuide,subjectGuide, match, topics:[], completedQuestionIds:[]};
  if (!match.selected) return result;
  const read = (table, params) => requestJson({base:sbBase(host)+'/rest/v1', pathname:'/'+table, token, apikey:true, params});
  try {
    const id=match.selected.id;
    const history=await teacherPost({host,token},'/api/teacher/wrong-book',{student_ids:[id]});
    if(!Array.isArray(history.data))throw Error('错题记录格式异常');
    const rows=history.data.filter(r=>(r.student_id || r.user_id)===id);
    const reviews=rows.filter(r=>r.source_type==='paper_review' && r.source_ref_id)
      .sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
    const last=reviews.filter(r=>r.source_ref_id===reviews[0]?.source_ref_id);
    const complete=Array.isArray(history.attemptedQuestionIds?.[id]) && last.every(r=>typeof r.mastered==='boolean');
    result.completedQuestionIds=[...new Set([...rows.map(r=>r.question_id),...(history.attemptedQuestionIds?.[id] || [])].filter(Boolean))];
    result.history={complete,total:last.length,mastered:last.filter(r=>r.mastered).length,source_ref_id:last[0]?.source_ref_id || null};
    result.historyStatus=complete?'已读取错题本及学习记录':'历史接口尚未返回完整学习记录，请核对排重';
  } catch {
    result.history={complete:false};result.historyStatus='讲评历史读取失败，请老师确认排重';
  }
  const topics = new Map(),searched=new Set();
  for (const keyword of keywords) {
    searched.add(keyword);
    let {nodes} = await service.knowledgeNodes({keyword,limit:50});
    if(!nodes.length){
      const short=keyword.match(shortWords) || [];
      for(const term of new Set(short.filter(t=>t!==keyword))){
        searched.add(term);
        const found=await service.knowledgeNodes({keyword:term,limit:50});
        nodes=[...new Map([...nodes,...found.nodes].map(n=>[n.id,n])).values()];
      }
    }
    topics.set(keyword,{keyword,nodes});
  }
  for (const id of new Set(knowledgeIds)) {
    const [node] = await read('knowledge_tree',{id:'eq.'+id,select:'id,name,type,is_leaf'});
    topics.set('id:'+id,{knowledgeId:id,keyword:node?.name,nodes:node?[node]:[]});
  }
  for (const topic of topics.values()) {
    const args = topic.knowledgeId ? {category:topic.keyword} : {keyword:topic.keyword};
    let {questions} = topic.keyword ? await service.paperBankTool('bank_search',{...args,subject:{math:'数学',english:'英语',it:'信息科技'}[subject],limit:50}) : {questions:[]};
    if(!questions.length && !topic.knowledgeId){
      const terms=topic.keyword.match(shortWords) || [];
      for(const term of new Set(terms.filter(t=>t!==topic.keyword))){
        questions.push(...(await service.paperBankTool('bank_search',{keyword:term,subject:{math:'数学',english:'英语',it:'信息科技'}[subject],limit:50})).questions);
      }
      questions=[...new Map(questions.map(q=>[q.id,q])).values()];
    }
    result.topics.push({...topic,questions:questions.filter(q => !result.completedQuestionIds.includes(q.id) &&
      (!topic.knowledgeId || String(q.knowledge_id) === topic.knowledgeId)).slice(0,limit).map(q => ({
        questionId:q.id,summary:String(q.content ?? '').slice(0,200),knowledgeId:q.knowledge_id,knowledgePoint:q.knowledge_point,
      }))});
  }
  result.reportId=startReport(service,userId,result.topics.flatMap(t=>t.questions.map(q=>q.questionId)),result.topics.flatMap(t=>t.nodes),[...searched],JSON.stringify([classId,match.selected.id,subject]),args.reportId,result.history);
  return result;
}

export async function englishHandwriting(service,{jpeg,stem}){
  const {host,token}=await service.requireTeacher();
  if(typeof stem!=='string'||!stem.trim()||stem.length>2400||typeof jpeg!=='string'||jpeg.length>2000000||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg))throw new WeeklyError('请选择单题 JPEG 照片并填写原句');
  const bytes=Buffer.from(jpeg,'base64');
  if(bytes.length>1500000||!bytes.subarray(0,3).equals(Buffer.from([255,216,255])))throw new WeeklyError('请选择压缩后的单题 JPEG');
  const result=await postMultipart((host===DEFAULT_HOSTS.teach?DEFAULT_HOSTS.tiku:host)+'/api/student/answer-image',token,()=>{
    const form=new FormData();form.set('mode','handwriting');form.set('subject','英语');form.set('stem',stem);
    form.set('file',new Blob([bytes],{type:'image/jpeg'}),'answer.jpg');return form;
  },30000);
  if(result?.success!==true || typeof result.text!=='string'||!result.text.trim())throw new WeeklyError('未识别到清晰的英文手写作答');
  return {text:result.text};
}

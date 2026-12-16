import { WeeklyError } from './http.js';
import { permanentUrl } from './mistake-media.js';
import { createHash } from 'node:crypto';

export function stop(code,message) { throw new WeeklyError(message,{code}); }
export function digest(value) { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }

export function checkText(value, student) {
  const s=String(value??'').normalize('NFKC');
  if (/姓名|学号|学生(?:姓名|答案|作答)|我的答案|红笔|批改|订正|手写|作答区|答题区|data:|https?:|<\/?(?:img|svg|iframe|script)\b|1[3-9]\d{9}/i.test(s)
    || (student?.length>=2 && s.includes(student)))
    stop('PAPER_PRIVACY','请移除姓名、作答、批改和图片链接，只保留干净原题与标准解析');
}
function columns(value, keys) {
  if (typeof value==='string') return value;
  if (!value || typeof value!=='object') stop('PAPER_FIELDS','请核对选项和小问');
  return Object.fromEntries(keys.filter(k=>['string','number','boolean'].includes(typeof value[k])).map(k=>[k,value[k]]));
}
// Never forward arbitrary OCR metadata, marking layers or page images.
export function cleanQuestion(q,keepImages,student) {
  q.originalNo=q.originalNo.trim();
  if(!/^pq-[a-zA-Z0-9_-]+$/.test(q.id)) stop('PAPER_FIELDS','草稿题 ID 无效');
  q.options=q.options.map(o=>columns(o,['label','text','value','content','key']));
  q.parts=q.parts.map(p=>columns(p,['label','content','stem','prompt','question','answer','reference_answer','analysis','score','type']));
  q.knowledge_points=q.knowledge_points.filter(k=>typeof k==='string');
  q.sourceRegion=q.sourcePage?'第 '+q.sourcePage+' 页':'未定位';
  for(const v of [q.originalNo,q.content,q.analysis,q.correct_option,q.options,q.parts,q.knowledge_points])
    checkText(JSON.stringify(v),student);
  q.images=keepImages?q.images.map(permanentUrl):[];
}
export function checkClean(d) {
  if (!d.commitOnly) return;
  const name=d.targetStudent?.selected?.full_name || d.targetStudent?.queryName;
  if(typeof d.title!=='string' || typeof d.subject!=='string') stop('PAPER_FIELDS','请核对标题和学科');
  checkText(d.title,name);
  for(const id of [d.targetKnowledgeId,...d.questions.map(q=>q.target_knowledge_id)])
    if(id!=null && id!=='' && (!['string','number'].includes(typeof id)||!/^\d+$/.test(String(id)))) stop('PAPER_FIELDS','知识点请传节点 ID');
  const seen=new Set(), keys=new Set();
  for (const q of d.questions) {
    if (!q.originalNo.trim() || seen.has(q.originalNo.trim()) || keys.has(q.id)) stop('PAPER_NUMBER','原题号及草稿题 ID 必须唯一');
    seen.add(q.originalNo.trim()); keys.add(q.id);
    if (q.images.length && !d.keepImages) stop('PAPER_PRIVACY','文字模式请移除配图，或明确勾选已清理题图');
    cleanQuestion(q,d.keepImages,name);
    if (q.images.some(url=>d.pages.some(p=>p.url===url))) stop('PAPER_PRIVACY','不能将整页作为题图，请仅保留已清理的局部图');
  }
}
export function previewKey(d,schoolId) {
  return digest([schoolId,d.id,d.revision,d.classId,d.title,d.subject,d.targetKnowledgeId,d.keepImages,d.questions]);
}
export function committed(draft,idempotent) {
  const reusedQuestionCount=draft.questions.filter(q=>q.reuseQuestionId).length;
  const questions=draft.questions.map(q=>({originalNo:q.originalNo,questionId:q.reuseQuestionId||draft.execution.questionIdMap[q.id],
    knowledgeId:q.target_knowledge_id||draft.targetKnowledgeId,reused:!!q.reuseQuestionId}));
  return {draft,commitOnly:true,idempotent,questions,questionIds:questions.map(q=>q.questionId),
    newQuestionCount:questions.length-reusedQuestionCount,reusedQuestionCount,recipientCount:0,
    generatedCount:0,examId:null,homeworkId:null};
}

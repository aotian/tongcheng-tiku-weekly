import {randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {WeeklyError} from './http.js';
import {renderPng} from './one-page-render.js';
import {pngBytes} from './mistake-media.js';

const subjects={math:'数学',english:'英语',it:'信息科技'};
const fields=['date','grade','edition','score','total','focus','detail','rows','number','stem','idea','missed','observation','training','plan'];
function fail(message,code='ONE_PAGE_INVALID'){throw new WeeklyError(message,{code})}
function read(file){
  try{return JSON.parse(readFileSync(file,'utf8'))}
  catch(e){if(e.code==='ENOENT')return null;throw e}
}
function write(file,value){
  const tmp=file+'.'+randomUUID();
  writeFileSync(tmp,value,{mode:0o600,flag:'wx'});renameSync(tmp,file);
}
const topic=q=>q.resolvedTopic||q.topicProposal||q.topic||q.plainTopic;
const example=q=>({number:q.number,stem:q.stem,idea:q.steps?.join(' '),missed:q.location});
function seed(report){
  const groups=new Map();
  const wrong=report.questions.find(q=>q.verdict==='错');
  if(!wrong)fail('没有已判错的题目，无法生成典型错题复盘');
  for(const q of report.questions){
    const key=topic(q);
    if(!groups.has(key))groups.set(key,{topic:key,numbers:[],method:'',status:'稳定'});
    const row=groups.get(key);
    row.numbers.push(q.number);
    if(q.verdict!=='对'){
      row.status=key===topic(wrong)?'先补':'后补';
      row.method ||= q.steps?.[0]||'';
    }
  }
  return {date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),
    grade:report.grade||'',edition:report.edition||'',score:report.score??'',total:report.total??'',
    focus:topic(wrong),detail:wrong.studentTip||'',rows:[...groups.values()],...example(wrong),
    observation:wrong.plainReason||'',training:'重做第 '+wrong.number+' 题',plan:wrong.studentTip||''};
}
function safeText(value){
  if(typeof value!=='string' || /学校|小学|中学|附中|校区|考号|准考证|学号|姓名|[\w.]+@|https?:|data:|\d{9,}|tiku_weekly_|\b(?:admin|aotian)\b|\b[\da-f]{8}-[\da-f]{4}-|\b(?:school|candidate id)\b/i.test(value))
    fail('请删除学校、姓名、考号、账号或链接，仅在选填姓名栏填写姓名');
  return value.trim();
}

function normalize(input,report,panel,complete){
  const allowed=panel?[...fields,'name']:fields;
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!allowed.includes(k)))
    fail('仅可提交一页版内容，姓名与确认仅限老师在面板操作');
  const d={};
  for(const key of allowed){
    if(key==='rows')continue;
    const val=input[key]??'';
    d[key]=safeText(['score','total'].includes(key)?String(val):val);
  }
  for(const k of ['score','total'])if(d[k] && !/^\d{1,4}(?:\.\d{1,2})?$/.test(d[k]))fail('请填写实际分数，未知留空');
  if(d.total && (+d.total<=0 || +d.score>+d.total))fail('请核对得分和满分');
  if(!/^\d{4}-\d\d-\d\d$/.test(d.date)||!Number.isFinite(Date.parse(d.date))||new Date(d.date).toISOString().slice(0,10)!==d.date)fail('请填写有效日期');
  if(!report.questions.some(q=>q.verdict==='错'&&q.number===d.number))fail('请从本次错题中选一道典型题');
  if(!Array.isArray(input.rows)||!input.rows.length||input.rows.length>8)fail('知识地图须有 1 至 8 行，请合并相关板块');
  const remaining=new Set(report.questions.map(q=>q.number));
  d.rows=input.rows.map(r=>{
    if(!Array.isArray(r?.numbers)||!r.numbers.length||!['先补','后补','稳定'].includes(r.status))
      fail('请核对每行的题号和情况');
    const numbers=r.numbers.map(n=>safeText(String(n)));
    for(const n of numbers)if(!remaining.delete(n))fail('题号重复或不属于本报告');
    return {topic:safeText(r.topic),method:safeText(r.method??''),numbers,status:r.status};
  });
  if(remaining.size)fail('请在知识地图中覆盖本报告的全部题号');
  if(complete){
    const body=JSON.stringify({...d,name:''});
    for(const value of [report.studentName,report.schoolName,report.examNumber]){
      if(value && body.includes(String(value)))fail('请移除正文里的姓名、学校或考号');
    }
    if(!d.grade||!d.edition)fail('请填写年级和教材版本');
    if(d.rows.some(r=>!r.method||!r.topic))fail('请补齐知识板块和核心方法');
    if(!d.focus||!d.stem||!d.idea||!d.missed||!d.observation||!d.training||!d.plan)
      fail('请补齐重点、典型错题复盘、学习观察与训练安排');
  }
  return d;
}

// Separate revision-bound draft. Never update the report or its approval.
export async function onePage(service,args,panel=false){
  const {userId}=await service.requireTeacher();
  if(!panel && Object.hasOwn(args,'confirm'))fail('仅教师面板可以确认一页版');
  const {reportId,revision,editId,draft}=args;
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reportId)||typeof reportId!=='string')fail('报告编号无效');
  const root=join(service.paperIntake.store.userDir(userId),'mistakes');
  const source=join(root,reportId+'.json'), dir=join(root,reportId), file=join(dir,'one-page.json');
  const report=read(source);
  if(!report?.revision || !Object.hasOwn(subjects,report.subject))fail('请先保存数学、英语或信息科技错题报告');
  const saved=read(file);
  // Confirming pending items and approving the unchanged source rotate the
  // revision. Retain the draft across these events, never the export consent.
  const sourceKey=createHash('sha256').update(JSON.stringify([report.subject,report.grade,
    report.savedContent,report.questions])).digest('hex');
  const current=saved?.sourceKey===sourceKey?saved:null;
  const confirmed=current?.revision===report.revision && !!current.confirmedAt;
  const approved=!!report.approvedAt && !report.pending.some(p=>!report.reviews?.some(r=>r.item===p));
  const pngPath=join(dir,'one-page.png');
  if(!draft){
    if(!panel && confirmed && approved)return {ok:true,pngPath};
    const {name,...content}=current?.draft??seed(report);
    return {ok:true,subject:subjects[report.subject],reportId,revision:report.revision,editId:current?.editId??null,
      draft:panel?{...content,name:name||''}:content,approved,confirmed,
      choices:report.questions.filter(q=>q.verdict==='错').map(example),
      next:'请补齐缺项并提交草稿，老师在错题待核对面板确认后导出。分数无依据时留空。'};
  }
  if(revision!==report.revision||editId!==(current?.editId??null))fail('报告或一页版已经更新，请重新打开');
  if(!panel && confirmed)fail('已确认的一页版仅可由老师在面板修改');
  const data=normalize(draft,report,panel,panel);
  const next={sourceKey,revision,editId:randomUUID(),draft:data};
  if(!panel){
    mkdirSync(dir,{recursive:true,mode:0o700});
    write(file,JSON.stringify(next));
    return {ok:true,reportId,editId:next.editId,next:'请老师打开错题待核对 → 试卷分析一页版，修改并确认。'};
  }
  if(args.confirm!==true||!approved)fail('请先处理待核对项并整份审核通过，再确认一页版','REVIEW_REQUIRED');
  const image=report.media?.['diagram:'+data.number]?.[0];
  if(image){
    if(image.role!=='diagram')fail('只允许报告中的示意图');
    pngBytes(image.inline);
  }
  const png=await renderPng({...data,subject:subjects[report.subject]},image?.inline);
  if(read(source)?.revision!==revision || (read(file)?.editId??null)!==(saved?.editId??null))
    fail('导出期间报告已更新，请重新打开');
  mkdirSync(dir,{recursive:true,mode:0o700});
  write(pngPath,png);
  next.confirmedAt=new Date().toISOString();
  write(file,JSON.stringify(next));
  return {ok:true,pngPath,editId:next.editId,inline:'data:image/png;base64,'+png.toString('base64')};
}

import {DEFAULT_HOSTS, requestJson, WeeklyError} from './http.js';

const operations = {
  list: ['按班级查询考试，可按课程、课次过滤', 'classId', 'courseId?', 'lessonId?'],
  detail: ['查看本班试卷、绑定任务及学生作答', 'classId','examId'],
  preview: ['获取教师只读预览入口，不进入学生端', 'classId','examId'],
  audit: ['查询考试维护记录','classId','examId'],
  reset: ['重置单生作答及评分','classId','examId','studentId'],
  archive: ['下架考试并保留作答，仍有已发布任务时拒绝','classId','examId'],
  replace: ['原地替换指定任务的考试，不自动下架旧卷','classId','examId','taskId','newExamId','courseId','lessonId'],
};
const writes = new Set(['reset','archive','replace']);
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function examTools(service,output,fail) {
  return Object.entries(operations).map(([op,[label,...keys]])=>{
    const properties=Object.fromEntries(keys.map(k=>[k.replace('?',''),{type:'string',description:'对应的 UUID'}]));
    if(writes.has(op)) Object.assign(properties,{confirm:{type:'boolean',default:false},previewKey:{type:'string'},reason:{type:'string',maxLength:240}});
    return {
      name:'tiku_weekly_'+(op==='list'?'exams':'exam_'+op),
      description:label+(writes.has(op)?'。先 confirm=false 完整展示预演，老师明确确认后用原参数和 previewKey 传 confirm=true，不自动重试。':''),
      parameters:{type:'object',additionalProperties:false,properties,required:keys.filter(k=>!k.endsWith('?'))},
      output,async execute(input){try{return await service.manageExam(op,input)}catch(e){return fail(e)}},
    };
  });
}

export async function manageExam(host,token,op,input={}) {
  if(!Object.hasOwn(operations,op)) throw new WeeklyError('未知考试操作',{code:'BAD_ACTION',status:400});
  const keys=operations[op].slice(1);
  const allowed=keys.map(k=>k.replace('?',''));
  if(writes.has(op)) allowed.push('reason','previewKey','confirm');
  if(Object.keys(input).some(k=>!allowed.includes(k)) || keys.some(k=>{
    const v=input[k.replace('?','')];
    return !(k.endsWith('?')&&v===undefined) && (typeof v!=='string'||!uuid.test(v));
  })) throw new WeeklyError('请分别填写考试、学生、班级或任务 ID，不要使用作业 ID',{code:'BAD_ID',status:400});
  const {examId,studentId,classId,confirm=false,previewKey}=input;
  if(typeof confirm!=='boolean'||(confirm&&!/^[0-9a-f]{64}$/.test(previewKey||'')))
    throw new WeeklyError('请先预演并由老师明确确认',{code:'PREVIEW_REQUIRED',status:409});
  const pathname='/api/teacher/exams/';
  let options;
  if(op==='list') options={pathname:pathname+'manage',params:input};
  else if(!writes.has(op)) options={pathname:pathname+examId+(op==='audit'?'/audit':'/submissions'),params:{classId}};
  else {
    const body={...input,confirm};
    if(op!=='replace') delete body.examId;
    if(op==='reset') delete body.studentId;
    const suffix=op==='reset'?examId+'/students/'+studentId+'/reset':op==='archive'?examId+'/archive':'replace';
    options={pathname:pathname+suffix,method:'POST',body};
  }
  let result;
  try {
    result=await requestJson({base:host===DEFAULT_HOSTS.teach?DEFAULT_HOSTS.tiku:host,token,...options});
  } catch(e) {
    if(e.status===409||confirm) e.fix='请刷新考试和审计记录，核实后重新预演，不自动重试。';
    throw e;
  }
  const data=result?.data;
  if(result?.success!==true||!data||(writes.has(op)&&(data.applied!==confirm||(!confirm&&!data.previewKey))))
    throw new WeeklyError('考试服务未确认操作结果，请查阅审计，不要重试',{code:'INVALID_RESPONSE'});
  if(op==='preview') return {examId,title:data.title,url:DEFAULT_HOSTS.teach+'/exam-do.html?preview=teacher&id='+examId};
  return Array.isArray(data)?{items:data}:data;
}

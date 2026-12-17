import { randomUUID } from 'node:crypto';
import { DEFAULT_HOSTS, requestJson } from './http.js';

function clean(value, limit, label) {
  if (typeof value !== 'string' || !value.trim() || /[|\t\r\n]/.test(value) || value.length > limit)
    throw new Error(label + '为空、超长或包含分隔符');
  return value.trim();
}

export function vocabularyTools(service, output, send = requestJson) {
  const grants = new Map();
  async function grant(auth, target, version) {
    if (!auth.userId || !auth.token) throw new Error('请先登录教师账号');
    await service.assertClassUsable(auth.host, auth.token, auth.userId, target.classId);
    const roster = await service.paperIntake.listClassStudentsRemote(auth.host, auth.token, target.classId);
    if (roster.filter(s => s.id === target.studentId && s.full_name === target.studentName).length !== 1)
      throw new Error('学生编号和姓名必须与本班最新名单完全一致');
    let result;
    try {
      result = await send({ base:DEFAULT_HOSTS.tiku, pathname:'/api/teacher/private-vocab',
        token:auth.token, method:'POST', body:{ ...target, confirm:!!version, ...(version ? { version } : {}) } });
    } catch (error) {
      if ([404,405,503].includes(error.status))
        throw new Error('私有开放接口未上线或暂不可用，不能确认已开放，请稍后重新预览核对');
      throw error;
    }
    if (!result || Object.keys(target).some(k => result[k] !== target[k]) ||
        !/^[a-f0-9]{64}$/.test(result.version) || (version && version !== result.version) ||
        !Array.isArray(result.words) || !result.words.length || !result.title ||
        result.words.some(w=>!w.word || !w.meaning) || result.isPublic !== false ||
        ((version || result.wordbookId) && (!result.wordbookId || result.ownerId !== target.studentId)))
      throw new Error('私有词表回执异常，请重新预览核实，不要重复操作');
    return result;
  }
  const pending = new Map();
  const tool = (name, description, properties, required, run) => ({
    name: 'tiku_weekly_vocab_' + name, description, output,
    parameters: { type: 'object', properties, required, additionalProperties: false },
    async execute(args) {
      try { return { ok: true, ...await run(args, await service.requireTeacher()) }; }
      catch (e) { return { ok: false, error: e.message }; }
    },
  });
  const str = { type: 'string' };
  return [
    tool('preview', '预览一份背单词学校同步词表，检查重复与缺项。只读，不分配学生。',
      { title: str, unit: str, grade: str, school: str, words: { type: 'array', items: {
        type: 'object', properties: { word: str, meaning: str }, required: ['word','meaning'], additionalProperties: false,
      } } }, ['title','unit','grade','words'], (a, auth) => {
        if (!Array.isArray(a.words) || !a.words.length || a.words.length > 1000) throw new Error('每份需要 1 至 1000 条');
        const seen = new Set();
        const words = a.words.map(({word,meaning}, i) => {
          const en = clean(word,600,'第 '+(i+1)+' 条英文');
          if (seen.has(en.toLowerCase())) throw new Error('第 '+(i+1)+' 条重复，请合并释义后预览');
          seen.add(en.toLowerCase());
          return { word: en, meaning: clean(meaning,300,'第 '+(i+1)+' 条中文') };
        });
        const title = clean(a.title,100,'标题');
        const body = { kind:'school_sync_pack', source:'manual', title,
          metadata:{source_type:'school_sync_pack',grade_level:clean(a.grade,32,'年级'),
            unit_label:clean(a.unit,80,'单元'),school_name:a.school?clean(a.school,80,'学校'):'',subject:'english'},
          wordsText:words.map(w=>w.word+'\t'+w.meaning).join('\n') };
        for (const [key,p] of pending) if (p.until <= Date.now()) pending.delete(key);
        if (pending.size >= 50) throw new Error('待确认预览过多，请稍后重试');
        const previewId=randomUUID();
        pending.set(previewId,{body,owner:auth.userId,until:Date.now()+15*60000,words});
        return {previewId,title,metadata:body.metadata,words:structuredClone(words),count:words.length,recipients:0};
      }),
    tool('submit','仅在老师确认后提交同一预览进入词库审核。不会开放给学生或修改学习计划。',
      {previewId:str,confirm:{type:'boolean'}},['previewId','confirm'],async(a,auth)=>{
        const p=pending.get(a.previewId);
        if(a.confirm!==true || !p || !auth.userId || auth.userId!==p.owner || Date.now()>=p.until) throw new Error('请由原教师重新预览并明确确认');
        pending.delete(a.previewId);
        const result=await send({base:DEFAULT_HOSTS.tiku,pathname:'/api/vocab/import-drafts',method:'POST',token:auth.token,body:p.body});
        const draft=result?.draft;
        if(!result?.success || !draft?.id || draft.review_status!=='submitted' || draft.submitter_id!==auth.userId ||
           draft.words?.length!==p.words.length || p.words.some((w,i)=>draft.words[i].word!==w.word||draft.words[i].meaning!==w.meaning))
          throw new Error('回执与预览不一致，请先查审核列表，勿重复提交');
        return {draftId:draft.id,status:'submitted',count:p.words.length,recipients:0};
      }),
    tool('private_preview','仅预览本人已审核的学校同步词表向指定一人私有开放。展示全部词条、班级、学生和现有开放状态，不修改计划。',
      {draftId:str,classId:str,studentId:str,studentName:str},['draftId','classId','studentId','studentName'],async(a,auth)=>{
        const target=Object.fromEntries(['draftId','classId','studentId','studentName'].map(k=>[k,clean(a[k],100,k)]));
        const result=await grant(auth,target);
        for(const [key,p] of grants) if(p.until<=Date.now()) grants.delete(key);
        if(grants.size>=50) throw new Error('待确认预览过多，请稍后重试');
        const previewId=randomUUID();
        grants.set(previewId,{target,owner:auth.userId,until:Date.now()+900000,expected:structuredClone(result)});
        return {...target,title:result.title,words:result.words,count:result.words.length,recipients:1,
          alreadyOpen:!!result.wordbookId,wordbookId:result.wordbookId,previewId};
      }),
    tool('private_open','老师逐词核对并明确确认后，仅对预览中的学生私有开放，再回读。不会更换学习计划。',
      {previewId:str,confirm:{type:'boolean'}},['previewId','confirm'],async(a,auth)=>{
        const p=grants.get(a.previewId);
        if(a.confirm!==true || !p || p.owner!==auth.userId || Date.now()>=p.until) throw new Error('请原教师重新预览并明确确认');
        grants.delete(a.previewId);
        const written=await grant(auth,p.target,p.expected.version);
        const read=await grant(auth,p.target);
        if(read.wordbookId!==written.wordbookId || (p.expected.wordbookId && read.wordbookId!==p.expected.wordbookId) ||
           [read,written].some(r=>r.version!==p.expected.version || r.title!==p.expected.title ||
             r.words.length!==p.expected.words.length || r.words.some((w,i)=>w.word!==p.expected.words[i].word || w.meaning!==p.expected.words[i].meaning)))
          throw new Error('回读不一致，开放状态待核实，请勿重复操作');
        return {...p.target,wordbookId:read.wordbookId,count:read.words.length,recipients:1,
          verified:true,idempotent:written.idempotent,isPublic:false};
      }),
  ];
}

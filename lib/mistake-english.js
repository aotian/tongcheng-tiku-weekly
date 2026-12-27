import { WeeklyError } from './http.js';
export const englishReasons={
  词性判断:'还需要先看空格要填哪类词',固定搭配:'还需要记牢哪些词通常放在一起',
  构词法:'还需要练习怎样把一个词变成所需的形式',时态语态:'还需要看清动作发生的时间和谁做了这个动作',
  句型规则:'换一种说法时还需要检查句子结构',主谓一致:'还需要按主语选对动词形式',
  上下文信号:'还需要联系前后句找提示',拼写:'需要再核对字母和词尾'
};
const fail=(code,message)=>{throw new WeeklyError(message,{code});};
export function requireSubject(value){
  if(!value)fail('SUBJECT_REQUIRED','请选择数学、英语或信息科技');
  if(!['math','english','it'].includes(value))fail('SUBJECT_UNSUPPORTED','该学科尚未接入');
  return value;
}
export function subjectFor(value,cls){
  if(value!==undefined)return requireSubject(value);
  const known={信息科技:'it',信息技术:'it',it:'it',数学:'math',math:'math',英语:'english',english:'english'};
  if(cls?.subject)return requireSubject(known[String(cls.subject).toLowerCase()] || 'unsupported');
  const name=cls?.name || '';
  const math=/数学|\bmath\b/i.test(name),english=/英语|\benglish\b/i.test(name);
  if(/信息科[技]|信息技术/.test(name))return requireSubject(math||english?null:'it');
  return requireSubject(math!==english?(math?'math':'english'):null);
}
const word=c=>Boolean(c && /[\p{Script=Latin}\p{N}]/u.test(c));
export function signalRanges(stem,signal){
  const hits=[];
  if(!signal)return hits;
  for(let i=stem.indexOf(signal);i>=0;i=stem.indexOf(signal,i+signal.length)){
    const end=i+signal.length;
    if(!(word(signal[0]) && word(stem[i-1])) && !(word(signal.at(-1)) && word(stem[end])))hits.push([i,end]);
  }
  return hits;
}
export function strings(value,name,min,max=100){
  if(!Array.isArray(value)||value.length<min||value.length>max||value.some(v=>typeof v!=='string'||!v.trim())||new Set(value.map(v=>v.trim())).size!==value.length)fail('ENGLISH_FIELDS','请核对'+name);
  return value.map(v=>v.trim());
}
export function englishQuestion(q,row,pending){
  if(q.questionType)row.questionType=String(q.questionType).trim();
  if(q.compare)row.compare=String(q.compare).trim();
  if(row.answerKey){
    row.answerKeySource=q.answerKeySource?.trim?.();
    if(!row.answerKeySource)fail('ENGLISH_FIELDS','请填写答案来源');
    if(row.answerKeySource==='老师红笔')pending.push('第'+row.number+'题请确认老师红笔答案：'+row.answerKey);
  }
  if(row.verdict==='错'){
    row.signals=strings(q.signals,'原句信号词',1);
    for(const term of row.signals)if(!signalRanges(row.stem,term).length)fail('SIGNAL_NOT_IN_STEM','原句中找不到完整信号词：'+term);
  }
}
const normalized=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
export function englishExercise(e,row,questions){
  if(questions.map(q=>normalized(q.stem.split(/[（\n]/)[0])).some(stem=>stem && [row.prompt,e.passage].some(s=>typeof s==='string' && normalized(s).includes(stem))))fail('COPIED_EXERCISE','自拟练习请换用新的句子');
  if (e.blanks) return;
  row.acceptedAnswers=strings(e.acceptedAnswers,'自拟练习的 acceptedAnswers',1);
  const accepted=new Set(row.acceptedAnswers.map(normalized));
  const variants=row.answer.split(/\s*(?:\/|\||、|或)\s*/);
  for(const answer of variants){
    const m=answer.match(/^\(the\)\s*(.+)$/i);
    const needed=m?[m[1],'the '+m[1]]:[answer];
    if(needed.some(v=>!accepted.has(normalized(v))))fail('ANSWERS_INCOMPLETE','请列全参考答案的可接受写法');
  }
  // In a verb + superlative adverb gap the article may be omitted.
  const adverbGap=/\b(?:run|runs|ran|work|works|worked|arrive|arrives|arrived|speak|speaks|spoke)\s+_+(?!\s+[a-z]+\b)/i;
  const superlative=row.answer.match(/^(?:the\s+)?([a-z]+est|best|worst|most\s+[a-z]+ly)$/i);
  if(adverbGap.test(row.prompt) && superlative){
    const base=superlative[1];
    if(![base,'the '+base].every(v=>accepted.has(normalized(v))))fail('ANSWERS_INCOMPLETE','此处副词最高级带或不带 the 的写法均须列出');
  }

}
export function diagnosis(input,wrong){
  if(!wrong.length)return null;
  if(typeof input?.advice!=='string'||!input.advice.trim())fail('ENGLISH_DIAGNOSIS','请填写本次习惯建议');
  const counts=new Map();
  for(const q of wrong)for(const cause of new Set(q.causes))counts.set(cause,(counts.get(cause)||0)+1);
  const count=Math.max(...counts.values());
  return {advice:input.advice.trim(),tags:strings(input.tags,'2–3 个结构标签',2,3),count,
    causes:[...counts.keys()].filter(k=>counts.get(k)===count),total:wrong.length};
}
export const diagnosisLine=d=>d.total+' 道错题中，'+d.causes.join('、')+(d.causes.length>1?'各出现 ':'出现 ')+d.count+' 次。';

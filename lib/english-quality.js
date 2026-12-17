import {rows} from './course-audio.js';

export const rhythm = [
  ['entry_review',8,3], ['unit_warmup',5,1], ['vocabulary',19,3], ['listening',13,12],
  ['text_study',21,2], ['language_focus',16,3], ['guided_practice',16,3],
  ['output',11,0], ['exit_assessment',11,3],
];
const canonical = s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function checkEnglish(input,course,warnings){
  const intensive=course.classMinutes===120;
  const stages=input.stages || [];
  const fail=msg=>{throw new Error('英语教研检查：'+msg);};
  const seen=new Set((input.historyQuestions||[]).map(canonical));
  const ids=new Set(), numbers=new Set();
  if(intensive) {
    if(course.lessonKind!=='unit_review'||stages.length!==9) fail('120 分钟课请按九阶段模板填写 stages');
    for(const [i,[id,minutes,min]] of rhythm.entries()) {
      const s=stages[i], q=s.quickChecks || (s.quickCheck?[s.quickCheck]:[]);
      if(s.id!==id || s.minutes!==minutes || q.length<min)fail(id+' 需要 '+minutes+' 分钟，至少 '+min+' 道自检');
      if(id==='listening' && (q.length!==12 || q.some(x=>!x.listeningText?.trim())))fail('听力须逐题提供 12 段听力稿');
      if(id==='output' && !(s.writingTasks?.length || s.reciteLines?.length))fail('需要写作或背诵输出');
      if(id==='vocabulary' && !(s.wordFamilies?.length || s.words?.length || s.vocabCards?.length))fail('缺少词汇讲解');
      if(id==='text_study' && !s.passageParagraphs?.length)fail('缺少课文');
      if(['listening','language_focus','guided_practice'].includes(id) && !(s.grammarSlides?.length||s.sentences?.length||s.closeReading?.length))
        fail(id+' 需要先呈现知识或方法再做题');
      for(const x of q) if(!x.question?.trim() || !x.options?.length || !x.source?.trim() ||
        !['hint','steps','pitfall'].every(k=>x.explain?.[k]?.trim()))fail(id+' 自检需有题干、选项、出处及完整三级提示');
    }
    course.intensive=true;
  }
  let n=0,missing=0,sourceMissing=0;
  for(const s of course.slides) {
    if(ids.has(s.id))fail('页面编号重复');
    ids.add(s.id);
    for(const r of rows(s)) if(!/[\u3400-\u9fff]/u.test(r.cn||''))missing++;
    if(s.type!=='quick-check')continue;
    if(s.stage!=='study'||s.audience==='teacher'||s.audience==='student')fail('自检题必须师生同号同题');
    s.number=String(s.number || n+1);
    if(!/^[\w.()-]{1,24}$/.test(s.number)||numbers.has(s.number))fail('题号无效或重复');
    numbers.add(s.number); n++;
    const key=canonical(s.question);
    if(seen.has(key))fail('第 '+s.number+' 题与历史或本讲题干重复，请复核');
    seen.add(key);
    if(!s.origin)sourceMissing++;
    if(intensive && (s.options?.length<2 || s.options.filter(o=>o.key===s.answer).length!==1))
      fail('第 '+s.number+' 题选项或答案无效');
  }
  if(missing)fail(missing+' 条词句或课文缺中文译文');

  if(sourceMissing)warnings.push('待核实：'+sourceMissing+' 题缺出处');
  if(!input.historyQuestions?.length)warnings.push('待核实：未提供历史题干，未完成历史查重');
  warnings.push('待核实：教材音色、译文和出处准确性、图片水印及未列出的教辅品牌；题干查重不覆盖语义近似题。');
  return {questions:n,translationGaps:missing,historyCount:input.historyQuestions?.length||0};
}
export function checkStudentText(slides,brands){
  const terms=['学而思','猿辅导','五三天天练','一课一练','OpenMAIC','PilotDeck',...(brands||[])];
  const check=x=>{
    if(typeof x==='string'){
      const text=x.replace(/<[^>]*>/g,'').replace(/\s/g,'').toLowerCase();
      if(terms.some(t=>t && text.includes(t.replace(/\s/g,'').toLowerCase())) ||
        /(?:水印|教辅品牌|内部教研|离线自学)/u.test(text)) throw new Error('学生端含教辅品牌或水印提示，请清理后重试');
    } else if(x && typeof x==='object')Object.values(x).forEach(check);
  };
  check(slides);
}

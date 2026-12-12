import { WeeklyError } from './http.js';
import { strings } from './mistake-english.js';

function fail(code, message) { throw new WeeklyError(message, {code}); }
function kind(type) {
  if (/选词填空|词框/.test(type)) return 'box';
  if (/完形|单项选择|单选/.test(type)) return 'choice';
  if (/词形转换|词形变化/.test(type)) return 'form';
  if (/句型转换|句子改写/.test(type)) return 'rewrite';
  return type;
}
const actions = {
  choice: [/选项|选支/, /差异|不同|区别|形态|形式|词义|搭配/, /信号|线索|提示词/],
  box: [/词框|词箱|框中|框内/, /词性/, /前后|结构|空前|空后/, /排除|剔除|去掉|干扰/],
  form: [/词性|哪类词/, /后缀|词尾/, /拼写/],
  rewrite: [/公式|句型|结构/, /改写|改成|改句|转换/, /单复数|主谓|时态|标点/]
};
export function checkTip(q) {
  if (!q.questionType) fail('QUESTION_TYPE_REQUIRED','请填写英语错题的原卷题型');
  if (actions[kind(q.questionType)]?.some(re=>!re.test(q.studentTip)))
    fail('TIP_ACTION_REQUIRED','第'+q.number+'题提醒请按'+q.questionType+'写出具体解题和复查动作');
}
export const units = x => x.blanks?.length || 1;
export const owners = x => [...new Set(x.blanks?.map(b=>b.forQuestion) || [x.forQuestion])];
export const gap = /_{2,}(?:\s*\d+\s*_+)?/g;
function options(value, answers) {
  if (!Array.isArray(value)) fail('OPTIONS_REQUIRED','选择题必须提供 options');
  const opts=strings(value,'3–4 个不同选项',3,4);
  if (answers.some(a=>!('ABCD'.slice(0,opts.length).split('').includes(a))))
    fail('OPTION_ANSWER','选择题答案请填写对应选项字母');
  return opts;
}
function wordBox(e,row) {
  if (!Array.isArray(e.wordBox) || e.wordBox.length<=row.blanks.length)
    fail('WORD_BOX_REQUIRED','wordBox 词数必须多于空数');
  row.wordBox=strings(e.wordBox,'词框',3);
  const n=row.wordBox.length;
  if (new Set(row.wordBox.map(w=>w.toLowerCase())).size!==n) fail('WORD_BOX_REQUIRED','词框不能有重复词');
  row.wordClasses=stringsByPosition(e.wordClasses,n);
  const used=new Set();
  for (const b of row.blanks) for (const a of b.acceptedAnswers) {
    if (!row.wordBox.includes(a) || used.has(a)) fail('WORD_BOX_ANSWER','答案必须在词框内，每词限用一次');
    used.add(a);
  }
  if (used.size===n || new Set(row.wordClasses).size<2)
    fail('WORD_BOX_DISTRACTOR','词框需保留不同词性的干扰项');
}
function stringsByPosition(values,n) {
  if (!Array.isArray(values)||values.length!==n||values.some(x=>typeof x!=='string'||!x.trim()))
    fail('WORD_CLASSES','请按词框顺序列出每个词的词性');
  return values.map(s=>s.trim());
}
export function practiceShape(e,row,owner,wrong) {
  const type=kind(owner.questionType);
  const mismatch=()=>fail('PRACTICE_TYPE','请按第'+owner.number+'题的原题型出题');
  if (e.questionType && kind(e.questionType)!==type) mismatch();
  row.questionType=owner.questionType;
  if (type==='box'||(type==='choice' && (e.blanks || e.passage))) {
    if (typeof e.passage!=='string'||!Array.isArray(e.blanks)||e.blanks.length<2||
        (type==='choice' && e.blanks.length>4)||e.passage.match(gap)?.length!==e.blanks.length)
      fail('PASSAGE_GAPS','请提供短文及与空格数量一致的 blanks');
    row.passage=e.passage.trim();
    if ((row.passage.match(/\b[a-z]+\b/gi)||[]).length<5 || /_+\s*\([a-z]+\)/i.test(row.passage))
      fail('PASSAGE_GAPS','请提供完整短文，不要改成括号给词');
    row.blanks=e.blanks.map(b=>{
      const forQuestion=b?.forQuestion??row.forQuestion;
      const q=wrong.find(q=>q.number===forQuestion);
      if (!q || kind(q.questionType)!==type || (forQuestion!==row.forQuestion && (type!=='box'||e.questionId))) mismatch();
      return {forQuestion,acceptedAnswers:strings(b?.acceptedAnswers,'各空可接受答案',1)};
    });
    if (row.blanks[0].forQuestion!==row.forQuestion) mismatch();
    if (type==='box') {
      wordBox(e,row);
      if (owners(row).length>1 && (![4,5].includes(row.blanks.length)||row.wordBox.length!==row.blanks.length+1))
        fail('WORD_BOX_SIZE','合并词框请用 5 选 4 或 6 选 5');
    }
    else {
      if (!Array.isArray(e.options)||e.options.length!==row.blanks.length)
        fail('OPTIONS_REQUIRED','微完形每空须有一组选项');
      row.options=row.blanks.map((b,i)=>options(e.options[i],b.acceptedAnswers));
    }
    row.answer=row.blanks.map(b=>b.acceptedAnswers.join(' / ')).join('；');
    return;
  }
  if (e.wordBox || e.blanks || (e.options && type!=='choice' && !/阅读/.test(type))) mismatch();
  if (type==='choice') {
    row.options=options(e.options,row.acceptedAnswers||[row.answer]);
    if (row.prompt.match(gap)?.length!==1 || /_+\s*\([a-z]+\)/i.test(row.prompt)) mismatch();
  } else if (type==='form') {
    if (row.prompt.match(/[(（][a-zA-Z -]+[)）]/g)?.length!==1 || /[.!?]\s+[A-Z]/.test(row.prompt)) mismatch();
  } else if (type==='rewrite') {
    if (!/[a-z].+[.?!]/i.test(row.prompt)||!/改为|改成|改写|转换|变为/.test(row.prompt)) mismatch();
    if (!row.acceptedAnswers) row.acceptedAnswers=strings(e.acceptedAnswers,'整句改写答案',1);
    if (row.acceptedAnswers.some(v=>!/[a-z]+\s+[a-z]+/i.test(v))) mismatch();
  } else {
    if (/首字母/.test(type)) { if (!/\b[a-z]_+/i.test(row.prompt)) mismatch(); }
    else if (/翻译/.test(type)) { if (!/翻译|译成|译为|英译汉|汉译英/.test(row.prompt)) mismatch(); }
    else if (/阅读/.test(type)) {
      if (typeof e.passage!=='string'||!e.passage.trim()) mismatch();
      row.passage=e.passage.trim();
      if (e.options) row.options=options(e.options,row.acceptedAnswers||[row.answer]);
    } else if (e.questionType!==owner.questionType || /_+\s*\([a-z]+\)/i.test(row.prompt)) mismatch();
  }
}
export function groupedCoverage(question,exercises) {
  const group=exercises.filter(x=>owners(x).includes(question.number));
  if (!group.some(x=>x.blanks)) return false;
  const count=group.flatMap(x=>x.blanks||[x]).filter(b=>b.forQuestion===question.number).length;
  const max=kind(question.questionType)==='choice'?4:owners(group[0]).length>1?3:5;
  if (group.length!==1||count<2||count>max)
    fail('PASSAGE_COVERAGE','第'+question.number+'题请用一篇短文覆盖至少两空，勿重复出题');
  return true;
}
export function teacherPractice(x) {
  const opts=v=>v.map((s,i)=>'ABCD'[i]+'. '+s).join('  ');
  return ['第'+owners(x).join('、')+'题',x.topic,x.questionId||x.source,x.prompt,x.passage,
    x.wordBox?.map((w,i)=>w+'（'+x.wordClasses[i]+'）').join(' / '),
    x.options && (x.blanks?x.options.map(opts).join('；'):opts(x.options)),
    x.blanks?.map((b,i)=>(i+1)+'→'+b.forQuestion+' '+b.acceptedAnswers.join(' / ')).join('；')||x.acceptedAnswers?.join(' / ')||x.answer
  ].filter(Boolean).join('　');
}

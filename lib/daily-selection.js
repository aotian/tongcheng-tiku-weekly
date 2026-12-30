// Pure selection and reporting. An assignment counts once per topic, not once per item.
export function day(date = Date.now()) {
  return new Date(+new Date(date) + 8 * 3600000).toISOString().slice(0, 10);
}
export const isDaily = (h) => /^每日练习\s*\d+\s*·/.test(h.title);
export function guardTitle(...fields) {
  if (/打卡|check[ -]?in|\bday\s*0?\d{1,2}\b|第\s*0?\d{1,2}\s*天/i.test(fields.join(' ')))
    throw Error('标题、学科或说明会触发打卡规则，请调整知识点');
}
export function automatic(q) {
  const key = q.correct_option ?? q.correct_answer ?? q.reference_answer ?? q.standard_answer;
  if (
    !String(key ?? '').trim() ||
    /待定|待补|暂无/.test(String(key)) ||
    q.parts?.length ||
    q.question_payload?.parts?.length
  )
    return false;
  if (['blank', 'fill_blank'].includes(q.type)) return true;
  return (
    ['choice', 'single_choice', 'multiple_choice'].includes(q.type) &&
    Object.keys(q.options || {}).length >= 2
  );
}
function normalize(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^\s*(?:第?\d+[.、题]|\(\d+\))\s*/, '')
    .replace(/\d+(?:\.\d+)?/g, '#')
    .replace(/[\s\p{P}]/gu, '');
}
export function similar(a, b) {
  if (a.id === b.id) return true;
  const x = normalize(a.stem),
    y = normalize(b.stem);
  if (x === y || (x.length >= 7 && x.slice(0, 7) === y.slice(0, 7))) return true;
  if (a.scene && a.scene === b.scene) return true;
  // Same story with different quantities or a paraphrased lead-in.
  const scenes = [
    '果园',
    '图书馆',
    '书架',
    '文具店',
    '运动场',
    '操场',
    '游泳池',
    '植树',
    '折纸船',
    '买水果',
    '购物',
    '养殖场',
    '停车场',
    '分糖果',
    '跑步',
    '火车站',
    '电影院',
  ];
  if (scenes.some((word) => x.includes(word) && y.includes(word))) return true;
  const grams = (s) => new Set(Array.from({ length: s.length - 2 }, (_, i) => s.slice(i, i + 3)));
  const l = grams(x),
    r = grams(y);
  return (
    Math.min(l.size, r.size) >= 4 && [...l].filter((g) => r.has(g)).length >= 0.55 * Math.min(l.size, r.size)
  );
}
export function history(records) {
  const used = new Set(),
    stats = new Map();
  for (const { items, source } of records) {
    const groups = new Map();
    for (const i of items) {
      if (i.id) used.add(i.id);
      if (!i.topic) continue;
      if (!groups.has(i.topic)) groups.set(i.topic, []);
      groups.get(i.topic).push(i.right);
    }
    for (const [topic, results] of groups) {
      const stat = stats.get(topic) || { wrong: 0, streak: 0 };
      if (results.includes(false)) {
        if (source) (stat.sources ??= []).push(source + ' 错 ' + results.length + ' 题');
        stat.streak = 0;
        stat.wrong += results.filter((x) => x === false).length;
      } else if (results.every((x) => x === true)) stat.streak++;
      stats.set(topic, stat);
    }
  }
  return { used, stats };
}
export function summary(record) {
  if (!record) return '暂无有效的每日练习。';
  const { title, items } = record;
  if (!items.length) return title + '\n尚无有效提交，暂不统计。';
  const graded = items.filter((i) => i.right != null),
    correct = graded.filter((i) => i.right);
  const notes = [
    title,
    '共 ' + items.length + ' 题，已评分 ' + graded.length + ' 题，其中答对 ' + correct.length + ' 题。',
  ];
  if (items.length > graded.length) notes.push('另有 ' + (items.length - graded.length) + ' 题待批改。');
  const topics = [
    ...new Set(
      graded
        .filter((i) => !i.right)
        .map((i) => i.name)
        .filter(Boolean),
    ),
  ];
  if (topics.length) notes.push('建议复习：' + topics.join('、') + '。');
  return notes.join('\n');
}
export function cleanTopic(s=''){
 return s.replace(/[（(【\[]\s*(?:待核对|待确认|待审核|待修订|内部|暂定|未核对|待补充|待校对)\s*[）)】\]]/g,'').replace(/第\s*[一二三四五六七八九十百0-9.]+\s*(?:章|节|单元)\s*/g,'').trim();
}
export function simpleTopic(name){
 const parts=cleanTopic(name).split(/\s*·\s*/).filter(Boolean);
 const [parent,leaf]=parts;
 if(!leaf)return parent || '未命名知识点';
 if(leaf.startsWith(parent))return leaf;
 if(parent.includes(leaf)||/^(应用|图像与性质|图象与性质|基本性质|概念|性质)$/.test(leaf))return parent;
 return parts.join('·');
}
export function difficulty(value){
 if(['基础','简单','easy',1,2,'1','2'].includes(value))return '基础';
 if(['中等','medium',3,'3'].includes(value))return '中等';
 if(['难','困难','hard',4,5,'4','5'].includes(value))return '难';
 return '未标难度';
}
export function recommend(bank, records, input, reserved = new Set()) {
  const { used, stats } = history(records);
  const excluded = (input.exclude || []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const pool = bank.filter(
    (q) =>
      !q.batchExcluded &&
      !reserved.has(q.id) &&
      !used.has(q.id) &&
      (!q.paper || input.includePaper === true) &&
      !excluded.some((t) => [q.paper, ...(q.batchTitles || [])].join('、').toLowerCase().includes(t)),
  );
  const preference=input.difficulty??'中等';
  if(!['基础','中等','不限'].includes(preference))throw Error('请选择有效难度');
  const auto=q=>q.auto && q.difficulty!=='难';
  const priority=q=>preference==='不限'?0:q.difficulty===preference?0:['基础','中等'].includes(q.difficulty)?1:2;
  pool.sort((a,b)=>priority(a)-priority(b));
  const topics = [
    ...new Map(
      bank.map((q) => [q.topic, { id: q.topic, name: q.name, grade: q.grade, unnamed: q.unnamed }]),
    ).values(),
  ];
  for (const t of topics) {
    Object.assign(t, { wrong: 0, streak: 0 }, stats.get(t.id));
    t.available = pool.filter((q) => q.topic === t.id && auto(q)).length;
  }
  topics.sort(
    (a, b) =>
      Number(!!a.unnamed) - Number(!!b.unnamed) ||
      b.wrong - a.wrong ||
      b.available - a.available ||
      b.streak - a.streak,
  );
  const count = input.count ?? 5;
  if (!Number.isInteger(count) || count < 1 || count > 20) throw Error('题量须为 1–20 道');
  const ids = input.topics?.length
    ? input.topics
    : topics
        .filter(
          (t) => t.available > 0 && t.streak < 2 && (t.wrong > 0 || !input.grade || t.grade === input.grade),
        )
        .slice(0, Math.min(3, count))
        .map((t) => t.id);
  if (new Set(ids).size !== ids.length || ids.length > Math.min(3, count))
    throw Error('请选择 1–3 个不同知识点，题量不能小于知识点数量');
  const selected = ids.map((id) => topics.find((t) => t.id === id));
  if (selected.includes(undefined)) throw Error('所选知识点不在本校当前学科题库中');
  const slots = Array.from({length:count},(_,i)=>{
    const pick=input.picks?.[i];
    if(!pick)return selected[i%selected.length];
    const topic=pool.find(q=>q.id===pick)?.topic;
    const slot=selected.find(s=>s.id===topic);
    if(!slot)throw Error('题目已不可选或跨知识点，请重新选择');
    return slot;
  });
  if (input.picks && input.picks.length !== count) throw Error('选题已变化，请重新生成');
  const picks = [],
    substitutions = [];
  for (const [i, t] of slots.entries()) {
    const distinct = (q) => !picks.some((p) => p && similar(q, p));
    const valid = (q) => q.topic === t?.id && distinct(q);
    const pick = input.picks?.[i];
    let q = pick ? pool.find((q) => q.id === pick && valid(q)) : pool.find((q) => auto(q) && valid(q));
    if (!q && t && !pick && !pool.some((x) => auto(x) && valid(x))) {
      for (const other of selected.filter((x) => x !== t && x.wrong && x.streak < 2)) {
        q = pool.find((x) => x.topic === other.id && auto(x) && distinct(x));
        if (q) {
          slots[i] = other;
          substitutions.push('第' + (i + 1) + '题：' + t.name + '可选题不足，已用' + other.name + '补足');
          break;
        }
      }
    }
    if (pick && !q) throw Error('题目已不可选、跨知识点或与其他题情境相似，请重新选择');
    picks.push(q || null);
  }
  if(preference!=='不限' && picks.filter(q=>q?.difficulty==='难').length>1) throw Error('难题最多 1 道');
  const rank=q=>({'基础':1,'中等':2,'难':4}[q?.difficulty]??3);
  const ordered=picks.map((q,i)=>({q,t:slots[i],i})).sort((a,b)=>rank(a.q)-rank(b.q));
  ordered.forEach(({q,t},i)=>{picks[i]=q;slots[i]=t});
  for(const [i,s] of substitutions.entries())substitutions[i]=s.replace(/^第(\d+)题/,(_,n)=>'第'+(ordered.findIndex(x=>x.i===Number(n)-1)+1)+'题');
  const gaps = selected
    .map((t) => ({ name: t.name, missing: slots.filter((s, i) => s === t && !picks[i]).length }))
    .filter((g) => g.missing);
  if (!selected.length) gaps.push({ name: '没有合适的知识点，请指定知识点或补题', missing: count });
  const alternatives = slots.map((t, i) =>
    pool.filter(
      (q) =>
        (preference==='不限'||q.difficulty!=='难'||!picks.some((p,j)=>i!==j&&p?.difficulty==='难')) && q.topic === t?.id && q.id !== picks[i]?.id && !picks.some((p, j) => i !== j && p && similar(p, q)),
    ),
  );
  return { topics, selected, picks, gaps, alternatives, slots, substitutions };
}

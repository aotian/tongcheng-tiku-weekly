import { WeeklyError } from './http.js';
import { comparison } from './mistake-equality.js';
import { batches, bounded } from './mistake-recheck.js';
export { reviewer } from './mistake-recheck.js';
const valid = (v) => typeof v === 'string' && v.trim() && v.length <= 2000;
export const openTask = (q) =>
  /^(?:证明|作图)$/.test(q.questionType || q.type) ||
  /证明题|作图题|求证|证明[：:]|请证明|试证明|作图|画出|请画/.test(
    [q.type, q.questionType, q.stem].join(' '),
  );
export const needsFigure = (q) =>
  !!(q.needsImage || q.crop || /如图|下图|图中|看图|图所示|见图/.test(q.stem));
function redEvidence(q, raw) {
  const mark = (q.redMark || '').trim().replace(/^(?:红笔|答案|老师批改)[：:]?\s*/, '');
  const sign = /^(√|✓|✔|对|正确|勾|打勾)$/.test(mark)
    ? '对'
    : /^(×|✗|✘|错|错误|叉|打叉)$/.test(mark)
      ? '错'
      : null;
  const answer = raw.answerKeySource === '老师红笔' ? q.answerKey : raw.redAnswer;
  const extracted = mark.match(/(?:改写为|旁写|得到|写出|[,，]得)\s*([^，。]+)$/)?.[1];
  const key =
    valid(answer) && !/^(无|无红笔|未批改)$/.test(answer.trim())
      ? answer
      : extracted || (!sign && /^(?:[A-Za-z]+|[-+√\d./]+)$/.test(mark) ? mark : null);
  const present = !!key || !/^(无|无红笔|没有红笔|未批改|无批改|没有)?$/.test(mark);
  return { sign, key, present };
}
export async function triage(record, input, solve, options = {}) {
  const signal = options.signal || AbortSignal.timeout(180000);
  const images = new Map();
  const qs = record.questions;
  const red = qs.map((q, i) => redEvidence(q, input.questions[i]));
  const available = options.bank || new Map();
  let vision = false;
  const affected = qs.filter((q) => !openTask(q) && (available.get(q.number)?.length || needsFigure(q)));
  if (affected.length)
    try {
      vision = await bounded(() => solve.images(signal), signal);
    } catch {}
  record.visionBlocked = vision ? [] : affected.map((q) => q.number);
  const rows = [];
  for (const [i, q] of qs.entries()) {
    q.first = { answer: q.answer, verification: q.verification };
    if (openTask(q)) continue;
    const clean = available.get(q.number);
    if (clean?.length === 1 && vision) images.set(q.number, clean);
    else if (clean?.length || needsFigure(q) || input.questions[i].needsImage) continue;
    rows.push({ number: q.number, stem: q.stem });
  }
  const opts = { ...options, signal };
  // Leave time for independent equivalence and evidence checks on slow vision models.
  const solveSignal = AbortSignal.any([signal, AbortSignal.timeout(120000)]);
  const second = await batches(rows, solve, 'solve', { ...opts, signal: solveSignal, images });
  const mandatory = new Set();
  const unknown = [],
    questions = new Map();
  function compare(q, label, left, right) {
    const key = label + ':' + q.number;
    const answer = comparison(q, left, right);
    if (answer === 'manual') {
      mandatory.add(q);
      questions.set(key, null);
      return;
    }
    if (answer === null) unknown.push({ number: key, left, right });
    questions.set(key, answer);
  }
  for (const [i, q] of qs.entries()) {
    if (openTask(q)) continue;
    const result = second.get(q.number);
    if (valid(result?.answer) && valid(result.verification) && !/无法|不确定|缺图/.test(result.answer)) {
      q.second = { answer: result.answer.trim(), verification: result.verification };
      compare(q, 'second', q.answer, q.second.answer);
    }
    if (red[i].key) compare(q, 'red', q.answer, red[i].key);
    if (red[i].present || q.verdict === '错' || q.verdict === '对')
      compare(q, 'original', q.original, q.answer);
    if (q.answerKey) compare(q, 'key', q.answerKey, q.answer);
  }
  const judged = await batches(unknown, solve, 'compare', opts);
  for (const [key, r] of judged) if (typeof r.equivalent === 'boolean') questions.set(key, r.equivalent);
  // A fresh blind call, with no answers, markings, comparison results or prior messages.
  const tieBreak = qs.filter(
    (q, i) =>
      q.second &&
      questions.get('second:' + q.number) !== true &&
      !mandatory.has(q) &&
      !red[i].present &&
      q.verdict === '对' &&
      questions.get('original:' + q.number) === true,
  );
  const third = await batches(
    tieBreak.map(({ number, stem }) => ({ number, stem })),
    solve,
    'solve',
    {
      signal,
      images,
      independent: true,
      progress: (_, i, total) => options.progress?.('third', i, total),
    },
  );
  unknown.length = 0;
  for (const q of tieBreak) {
    const result = third.get(q.number);
    if (!valid(result?.answer) || !valid(result.verification) || /无法|不确定|缺图/.test(result.answer))
      continue;
    q.third = { answer: result.answer.trim(), verification: result.verification };
    compare(q, 'third', q.answer, q.third.answer);
  }
  const checked = await batches(unknown, solve, 'compare', opts);
  for (const [key, r] of checked) if (typeof r.equivalent === 'boolean') questions.set(key, r.equivalent);
  const evidence = await batches(
    qs
      .filter((q) => q.verdict === '错' && !openTask(q))
      .map(({ number, stem, original, location, causes }) => ({ number, stem, original, location, causes })),
    solve,
    'cause',
    opts,
  );
  const issues = [];
  for (const [i, q] of qs.entries()) {
    const raw = input.questions[i],
      n = q.number,
      add = (msg) => issues.push('第' + n + '题：' + msg);
    const { sign, key, present } = red[i],
      wrong = q.verdict === '错',
      open = openTask(q);
    const answer = key ? questions.get('red:' + n) : null;
    const original = questions.get('original:' + n);
    if (key) q.redAnswer = key;
    const coherent =
      q.verdict !== '未批改' &&
      present &&
      (!sign || sign === q.verdict) &&
      (open ? !!sign : (sign || key) && (!key || answer === true) && original === (q.verdict === '对'));
    if (q.verdict === '未批改') add('未批改');
    else if (!present && wrong) add('没有红笔，判为错');
    else if (present && !coherent) add('答案与卷面红笔不一致或依据不明确');
    if (!open && !present && q.verdict === '对' && original !== true) add('判对但原答与答案未能核实一致');
    if (mandatory.has(q)) add('近似值或连等式需人工核对');
    if (q.second) {
      if (questions.get('second:' + n) !== true) {
        if (!mandatory.has(q) && key && coherent && answer === true) q.basis = '依据红笔，复核结果不同';
        else if (q.third && questions.get('third:' + n) === true) q.basis = '三次验算，两次一致';
        else {
          q.disputed = true;
          add('两次验算不一致');
          if (tieBreak.includes(q) && !q.third) add('第三次验算未完成');
        }
      }
    } else if (coherent) q.basis = '依据红笔，未独立验算';
    else if (!present || open) add(open ? '证明或作图缺少一致的红笔判定' : '未取得独立验算结果');
    if (!open && q.answerKey && questions.get('key:' + n) !== true) add('参考答案与验算结果不同');
    if (
      raw.unclear === true ||
      /无法辨认|看不清|模糊|不清晰|难辨/.test([q.original, q.redMark, q.correction].join(' '))
    )
      add('手写看不清');
    if (Number.isFinite(raw.score)) q.score = raw.score;
    if (
      raw.scoreMismatch === true ||
      (q.score != null &&
        (q.score < 0 ||
          q.score > Number(q.points) ||
          (wrong && q.score === Number(q.points)) ||
          (q.verdict === '对' && q.score < Number(q.points))))
    )
      add('得分对不上');
    if (wrong) {
      const check = evidence.get(n);
      if (!open && !coherent && check?.supported == null) add('错因证据不足');
      if (raw.causeMismatch === true || (!open && (check?.supported === false || original === true)))
        add('错因与作答需核对' + (valid(check?.reason) ? ' · ' + check.reason : ''));
    }
    if (q.answerKeySource === '老师红笔' && coherent)
      record.pending = record.pending.filter((p) => p !== '第' + n + '题请确认老师红笔答案：' + q.answerKey);
  }
  record.modelWarning = solve?.modelWarning?.();
  if (Number.isFinite(input.totalScore) && qs.every((q) => q.score != null)) {
    const sum = qs.reduce((s, q) => s + q.score, 0);
    if (Math.abs(sum - input.totalScore) > 1e-6)
      issues.push('整卷得分 ' + input.totalScore + ' 与逐题合计 ' + sum + ' 对不上');
  }
  record.pending = [...new Set([...record.pending, ...issues])];
}
export function reviewGroups(r) {
  const remaining = new Set(r.pending);
  const rows = r.questions.map((q) => {
    const reasons = r.pending.filter((p) => p.startsWith('第' + q.number + '题'));
    for (const p of reasons) remaining.delete(p);
    const {
      number,
      stem,
      answer,
      original,
      first,
      second,
      third,
      basis,
      needsUpdate,
      answerResolved,
      redMark,
      redAnswer,
      location,
      causes,
      steps,
      verdict,
      score,
      points,
    } = q;
    return {
      number,
      stem,
      answer,
      original,
      first,
      second,
      third,
      basis,
      needsUpdate,
      answerResolved,
      redMark,
      redAnswer,
      location,
      causes,
      steps,
      verdict,
      score,
      points,
      reasons,
      choices: q.bankChoices?.map((m) => m.inline),
    };
  });
  for (const p of remaining) rows.push({ reasons: [p] });
  for (const row of rows)
    row.done = !!r.approvedAt || row.reasons.every((p) => r.reviews?.some((v) => v.item === p));
  return rows;
}
export function confirmGroup(record, c) {
  const group = reviewGroups(record).find((g) => g.number === c.number && g.reasons.includes(c.group));
  const fail = (message) => {
    throw new WeeklyError(message, { code: 'REVIEW_REQUIRED' });
  };
  if (!group || group.done) fail('请刷新后核对');
  const q = record.questions.find((v) => v.number === c.number);
  if (q) {
    if (q.topicProposal && !q.resolvedTopic) {
      if (!valid(c.choice) || (c.choice !== q.topicProposal && !record.candidateTopics?.includes(c.choice)))
        fail('请选择知识点');
      q.resolvedTopic = c.choice;
      q.knowledgeId = record.topicNodes?.find(n=>n.name===c.choice)?.id;
      for (const e of record.exercises) if (e.forQuestion === q.number) e.topic = c.choice;
    }
    if (q.bankChoices?.length && !record.media['original:' + q.number]) {
      if (!Number.isInteger(c.image) || !q.bankChoices[c.image]) fail('请点选原题图');
      record.media['original:' + q.number] = [q.bankChoices[c.image]];
    }
    if (q.disputed && !q.answerResolved && !valid(c.answer)) fail('请明确选择核对后的答案');
    if (q.needsUpdate) {
      if (
        !c.update ||
        !valid(c.location) ||
        !Array.isArray(c.steps) ||
        !c.steps.length ||
        !c.steps.every(valid) ||
        c.location.trim() === q.location ||
        c.steps.join('').trim() === q.steps.join('').trim()
      )
        fail('请重新填写解法、错在哪里，并重新选择错因');
      q.needsUpdate = false;
    }
    if (c.answer !== undefined) {
      q.answerResolved = true;
      if (!valid(c.answer)) fail('请填写正确答案');
      if (c.answer !== q.answer) {
        if (!valid(c.verification)) fail('修改答案时请补充验算依据');
        q.answer = c.answer.trim();
        q.verification = c.verification.trim();
        if (q.verdict === '错') {
          q.needsUpdate = true;
          const issue = '第' + q.number + '题：解法、错因、错在哪里需更新';
          if (!record.pending.includes(issue)) record.pending.push(issue);
          record.reviews = record.reviews.filter((r) => r.item !== issue);
          return;
        }
      }
    }
    for (const k of ['original', 'location'])
      if (c[k] !== undefined) {
        if (!valid(c[k])) fail('请核对修改内容');
        q[k] = c[k].trim();
      }
    if (c.steps !== undefined) {
      if (!Array.isArray(c.steps) || !c.steps.length || !c.steps.every(valid)) fail('请填写解法');
      q.steps = c.steps;
    }
  }
  for (const item of group.reasons)
    if (!record.reviews.some((r) => r.item === item))
      record.reviews.push({ item, note: c.note.trim().slice(0, 500) });
}

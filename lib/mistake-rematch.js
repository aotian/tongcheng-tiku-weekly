import { originals } from './mistake-originals.js';
import { triage, needsFigure } from './mistake-triage.js';
import { bounded } from './mistake-recheck.js';

// Recompute generated findings only. A teacher edit, topic request or score conflict
// must not disappear just because the source illustration became available.
export async function rematch(service, ctx, record, edit, progress) {
  const signal = AbortSignal.timeout(180000);
  const bank = new Map();
  const partial = edit.edit === 'figure';
  if (partial) {
    const q = record.questions.find((q) => q.number === edit.number);
    const img = q?.bankChoices?.[edit.image];
    if (!Number.isInteger(edit.image) || !img) throw Error('请选择当前题目的子图');
    bank.set(q.number, [img]);
  } else {
    if (!edit.draftId) throw Error('请选择本班原卷');
    progress('images', 0, record.questions.length);
    const lookup = AbortSignal.timeout(30000);
    const found = await bounded(
      () => originals(service, ctx, record, { draftId: edit.draftId, questions: record.questions }, lookup),
      lookup,
    );
    if (!found.matched?.length) throw Error('原卷题号、题干或学校归属未能核实，请核对录入批次');
    record.draftId = edit.draftId;
    for (const [n, imgs] of found) bank.set(n, imgs);
    bank.unmatched = found.unmatched;
  }
  const changed = [];
  record.media ||= {};
  for (const q of record.questions) {
    if (partial && !bank.has(q.number)) continue;
    const prefix = '第' + q.number + '题';
    const key = 'original:' + q.number;
    const choices = bank.get(q.number);
    const unverified = bank.unmatched?.includes(q.number);
    const mismatch = prefix + '：原卷题号或题干未核实';
    if (!choices && !q.fromPaper && !q.bankChoices) {
      record.pending = record.pending.filter((p) => p !== mismatch);
      if (unverified) {
        record.pending.push(mismatch);
        record.reviews = record.reviews.filter((r) => r.item !== mismatch);
      }
      continue;
    }
    if (q.fromPaper) delete record.media[key];
    delete q.bankChoices;
    delete q.fromPaper;
    record.pending = record.pending.filter(
      (p) =>
        ![
          prefix + '原题图待核对',
          prefix + '：请点选题库子图',
          prefix + '：原卷题号或题干未核实',
          prefix + '：未取得独立验算结果',
          prefix + '：两次验算不一致',
          prefix + '：第三次验算未完成',
          prefix + '：近似值或连等式需人工核对',
          prefix + '：错因证据不足',
        ].includes(p),
    );
    record.reviews = record.reviews.filter((r) => !r.item?.startsWith(prefix));
    if (unverified) record.pending.push(prefix + '：原卷题号或题干未核实');
    if (choices?.length === 1) {
      if (q.verdict === '错') {
        record.media[key] = choices;
        q.fromPaper = true;
      }
    } else if (choices?.length > 1) {
      q.bankChoices = choices;
      record.pending.push(prefix + '：请点选题库子图');
    } else if (q.verdict === '错' && !record.media[key] && (needsFigure(q) || q.geometry || choices)) {
      record.pending.push(prefix + '原题图待核对');
    }
    for (const k of ['second', 'third', 'disputed', 'answerResolved', 'basis']) delete q[k];
    changed.push(q);
  }
  if (changed.length) {
    const fresh = { questions: changed, pending: [] };
    const solve = service.reviewSolver?.(record.reviewRoute);
    await triage(fresh, { questions: changed }, solve, { bank, signal, progress });
    record.modelWarning = fresh.modelWarning;
    record.visionBlocked = [
      ...(record.visionBlocked || []).filter((n) => !changed.some((q) => q.number === n)),
      ...fresh.visionBlocked,
    ];
    record.pending = [...new Set([...record.pending, ...fresh.pending])];
  }
  record.approvedAt = null;
  return changed.length;
}

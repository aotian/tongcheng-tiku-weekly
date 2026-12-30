import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const codes = /^(?:\d+|[a-z][\w-]*(?:\.[\w-]+)+)$/i;
export function readable(name) {
  return typeof name === 'string' && !codes.test(name.trim()) ? name.trim() : '';
}
export const subjectOf = (s) =>
  ({ math: '数学', english: '英语', chinese: '语文', physics: '物理', chemistry: '化学', it: '信息科技' })[
    s
  ] || s;
export function labelTopics(bank) {
  const labels = new Map();
  for (const q of bank) {
    if (!labels.has(q.topic)) labels.set(q.topic, new Set());
    if (readable(q.rawName)) labels.get(q.topic).add(readable(q.rawName));
  }
  for (const q of bank) {
    const names = labels.get(q.topic);
    q.rawName = names.size === 1 ? [...names][0] : '';
  }
  const unique = new Map(bank.map((q) => [q.topic, q]));
  const seen = new Map();
  for (const q of unique.values()) seen.set(q.rawName, (seen.get(q.rawName) || 0) + 1);
  for (const q of bank) {
    q.unnamed = !q.rawName;
    q.name = q.rawName || '未命名知识点';
    if (
      q.chapter &&
      q.rawName &&
      (seen.get(q.rawName) > 1 ||
        /^(应用|图像与性质|图象与性质|性质|概念|定义|计算|综合应用|基本性质)$/.test(q.rawName))
    )
      q.name = q.chapter + ' · ' + q.rawName;
  }
  return bank;
}

// Teacher-local, independent of the signed-off report. Never infer ownership from a title.
function approved(ctx, input) {
  if (!ctx.store?.userDir) return [];
  const dir = join(ctx.store.userDir(ctx.userId), 'mistakes');
  let files;
  try {
    files = readdirSync(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  const result = [];
  for (const file of files.filter((f) => /^[0-9a-f-]{36}\.json$/i.test(f))) {
    const r = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    if (!r.approvedAt || subjectOf(r.subject) !== subjectOf(input.subject) || !Array.isArray(r.questions))
      continue;
    const id = file.slice(0, -5),
      path = join(dir, id + '.daily-link.json');
    let owner = r;
    if (!r.studentId) {
      try {
        owner = JSON.parse(readFileSync(path, 'utf8'));
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
    if ((r.classId && r.classId !== input.classId) || (owner.classId && owner.classId !== input.classId))
      continue;
    if (owner.studentId && owner.studentId !== input.studentId) continue;
    result.push({ id, path, r, unbound: !owner.studentId, title: r.title || r.unit || '未命名试卷' });
  }
  return result;
}
export function linkReport(ctx, input) {
  const row = approved(ctx, input).find((x) => x.unbound && x.id === input.reportId);
  if (!row || input.confirm !== true || !input.subject) throw Error('请核实未关联报告及学生');
  writeFileSync(row.path, JSON.stringify({ classId: input.classId, studentId: input.studentId }), {
    flag: 'wx',
    mode: 0o600,
  });
  return { linked: true };
}
export function reportHistory(ctx, input, bank) {
  const local = approved(ctx, input);
  const unbound = [],
    unmatched = [],
    events = [];
  const topics = [...new Map(bank.map((q) => [q.topic, q])).values()];
  for (const { id, r, title, unbound: missing } of local) {
    if (missing) {
      if (ctx.panel) unbound.push({ id, title });
      continue;
    }
    const items = [];
    for (const q of r.questions.filter((q) => q.verdict === '错')) {
      const name = q.resolvedTopic || q.topicProposal || q.topic;
      const hits = q.knowledgeId
        ? topics.filter((t) => t.topic === String(q.knowledgeId))
        : topics.filter((t) => !t.unnamed && (t.rawName === name || t.name === name));
      if (hits.length !== 1) {
        unmatched.push({
          title,
          number: q.number,
          name: readable(name) || '未命名知识点',
          reason: hits.length ? '同名，请核对章节' : '题库无对应项',
        });
        continue;
      }
      const questionIds = [
        q.questionId,
        ...(r.exercises || [])
          .filter((e) => String(e.forQuestion) === String(q.number))
          .map((e) => e.questionId),
      ].filter(Boolean);
      items.push({ topic: hits[0].topic, right: false, number: String(q.number), questionIds });
    }
    events.push({ source: title, time: r.approvedAt, items });
  }
  return { events, unbound, unmatched };
}

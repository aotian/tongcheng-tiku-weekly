import { DEFAULT_HOSTS, requestJson } from './http.js';
import { permanentUrl, readBankImage } from './mistake-media.js';

const normal = (s) => String(s ?? '').replace(/\s+/g, '');
export async function originals(service, ctx, record, input) {
  const result = new Map();
  if (
    !record.questions.some((q) => q.verdict === '错') ||
    !(input.examId || input.paperTitle || record.title)
  )
    return result;
  try {
    const cls = await service.assertClassUsable(ctx.host, ctx.token, ctx.userId, record.classId);
    if (!cls?.schoolId) return result;
    const get = (pathname, params) =>
      requestJson({
        base: ctx.host === DEFAULT_HOSTS.teach ? DEFAULT_HOSTS.tiku : ctx.host,
        token: ctx.token,
        pathname,
        params,
      });
    const title = input.paperTitle || record.title;
    const data = await get('/api/teacher/resources', {
      kind: 'papers',
      scope: 'school',
      q: input.examId || title,
    });
    if (data.schoolId !== cls.schoolId || data.total > 20) return result;
    const matches = data.items.filter(
      (p) =>
        p.owner_scope === 'school' &&
        p.school_id === cls.schoolId &&
        (input.examId ? p.id === input.examId : p.title === title),
    );
    if (matches.length !== 1) return result;
    const { exam, questions, links } = await get('/api/teacher/exam-preview', { id: matches[0].id });
    if (exam.id !== matches[0].id || exam.school_id !== cls.schoolId) return result;
    const ids = new Set(links.map((l) => l.problem_id || l.question_id || l.quiz_question_id));
    for (const [i, q] of record.questions.entries()) {
      if (q.verdict !== '错') continue;
      const id = input.questions[i].questionId;
      const rows = questions.filter(
        (r) =>
          ids.has(r.id) &&
          r.school_id === cls.schoolId &&
          (!id || id === r.id) &&
          normal(r.content ?? r.stem) === normal(q.stem),
      );
      if (rows.length !== 1) continue;
      const r = rows[0];
      const images = r.images?.length
        ? r.images
        : (r.question_payload?.assets?.original_images ?? r.question_payload?.images);
      if (!Array.isArray(images) || !images.length) continue;
      try {
        const urls = [...new Set(images.map((img) => permanentUrl(img.url || img.src || img)))];
        const choices = [];
        for (const url of urls)
          choices.push({ role: 'original', url, inline: (await readBankImage(url)).inline });
        result.set(q.number, choices);
      } catch {
        result.set(q.number, []);
      }
    }
  } catch {
    /* Never guess the exam or use images outside the verified school. */
  }
  return result;
}

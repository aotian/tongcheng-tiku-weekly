import { localPapers } from './local-paper-index.js';
import { DEFAULT_HOSTS, requestJson } from './http.js';
import { permanentUrl, readBankImage } from './mistake-media.js';

import { parentNo, matchPaper, matchesStem, chooseFigures } from './paper-match.js';
export function candidates(service, userId, classId) {
  return localPapers(service.paperIntake?.store, userId, classId).map(({ draftId, title, questions }) => ({
    draftId,
    title,
    count: questions.length,
  }));
}
const normal = (s) => String(s ?? '').replace(/\s+/g, '');
export async function originals(service, ctx, record, input, signal) {
  const result = new Map();
  if (!(input.examId || input.paperTitle || input.draftId || record.title)) return result;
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
    const byNumber = new Map();
    const cache = new Map();
    const examNumbers = new Map();
    let questions, ids;
    if (input.draftId) {
      const paper = localPapers(service.paperIntake?.store, ctx.userId, record.classId).find(
        (d) => d.draftId === input.draftId,
      );
      if (!paper) return result;
      const source = service.paperIntake.store.load(ctx.userId, paper.draftId);
      if (
        source.execution.destination &&
        source.execution.destination !== 'default' &&
        source.execution.destination !== cls.schoolId
      )
        return result;
      for (const q of record.questions) {
        const match = matchPaper(q, paper);
        if (match) byNumber.set(q.number, match);
      }
      ids = new Set([...byNumber.values()].map((d) => d.id));
      questions = [];
      const queue = [...ids];
      async function worker() {
        while (queue.length) {
          signal?.throwIfAborted();
          const id = queue.shift();
          try {
            const data = await get('/api/teacher/resources', { kind: 'questions', scope: 'school', q: id });
            if (!data.invalid && data.schoolId === cls.schoolId)
              questions.push(
                ...data.items.filter(
                  (r) => r.owner_scope === 'school' && r.id === id && r.school_id === cls.schoolId,
                ),
              );
          } catch {
            /* An inaccessible question must never inherit another question's image. */
          }
        }
      }
      await Promise.all([worker(), worker(), worker()]);
    } else {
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
      const { exam, questions: rows, links } = await get('/api/teacher/exam-preview', { id: matches[0].id });
      if (exam.id !== matches[0].id || exam.school_id !== cls.schoolId) return result;
      for (const link of links) {
        const id = link.problem_id || link.question_id || link.quiz_question_id;
        const number = parentNo(link.originalNo ?? link.original_no ?? link.question_no);
        if (number) examNumbers.set(id, number);
      }
      questions = rows;
      ids = new Set(links.map((l) => l.problem_id || l.question_id || l.quiz_question_id));
    }
    for (const [i, q] of record.questions.entries()) {
      if (!q.stem?.trim()) continue;
      signal?.throwIfAborted();
      const id = input.questions[i].questionId;
      const source = byNumber.get(q.number);
      const rows = questions.filter(
        (r) =>
          ids.has(r.id) &&
          r.school_id === cls.schoolId &&
          (!id || id === r.id) &&
          (input.draftId
            ? source?.id === r.id && matchesStem(source.stem, r.content) && matchesStem(q.stem, r.content)
            : examNumbers.has(r.id)
              ? examNumbers.get(r.id) === parentNo(q.number) && matchesStem(r.content ?? r.stem, q.stem)
              : normal(r.content ?? r.stem) === normal(q.stem)),
      );
      if (rows.length !== 1) {
        if (input.draftId) (result.unmatched ||= []).push(q.number);
        continue;
      }
      if (input.draftId) (result.matched ||= []).push(q.number);
      const r = rows[0];
      const images = r.images?.length
        ? r.images
        : (r.question_payload?.assets?.original_images ?? r.question_payload?.images);
      if (!Array.isArray(images) || !images.length) continue;
      // Only question illustrations. Never use source pages, OCR originals or submission assets.
      if (
        images.some(
          (img) =>
            typeof img === 'object' &&
            (!img ||
              img.fullPage ||
              img.studentAnswer ||
              (img.role && !['original', 'figure', 'diagram', 'question'].includes(img.role))),
        )
      )
        continue;
      try {
        const urls = [
          ...new Set(chooseFigures(q, images).map((img) => permanentUrl(img.url || img.src || img))),
        ];
        const choices = [];
        for (const url of urls) {
          if (!cache.has(url)) cache.set(url, readBankImage(url));
          choices.push({ role: 'original', url, inline: (await cache.get(url)).inline });
        }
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

import { feedbackItem, feedback, pageFeedback, safeFeedback } from './daily-feedback.js';
import { labelTopics, readable, reportHistory, linkReport, subjectOf } from './daily-reports.js';
import { localPapers } from './local-paper-index.js';
import { randomUUID } from 'node:crypto';
import { requestJson, DEFAULT_HOSTS } from './http.js';
import { buildHomeworkBody, restBase } from './api.js';
import {
  cleanTopic,
  simpleTopic,
  difficulty,
  automatic,
  day,
  isDaily,
  guardTitle,
  recommend,
} from './daily-selection.js';

const v2 = 'homework-v2';
const previews = new Map(),
  locks = new Set();
function requireOk(condition, message) {
  if (!condition) throw Error(message);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const text = (x) =>
  String(x ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(
      /\$\$[\s\S]*?\$\$|\$[^$\n]*\$|<\/?(?:p|div|span|img|strong|em|b|i|u|sup|sub|ol|ul|li|table|tr|td|tbody|font)(?:\s+[^<>]*)?\/?>/gi,
      (x) => (x.startsWith('$') ? x : ' '),
    )
    .trim();
function gradeOf(name) {
  const match = String(name).match(/([一二三四五六七八九1-9])\s*年级/);
  if (!match) return '';
  const n = match[1];
  return (Number(n) ? '一二三四五六七八九'[Number(n) - 1] : n) + '年级';
}
const one = (h, id) => h.publish_type === 'targeted' && same(h.assigned_to, [id]);
async function resources(call, kind, school, edition) {
  const rows = [],
    nodes = new Map();
  for (let page = 1; ; page++) {
    const r = await call('resources', { kind, scope: 'school', edition, page });
    requireOk(
      r.schoolId === school && !r.invalid && r.page === page && Array.isArray(r.items),
      '本校资源或分页无法核实，请检查当前学校',
    );
    for (const node of r.nodes || []) nodes.set(String(node.id), node);
    for (const q of r.items) {
      requireOk(q.school_id === school && q.owner_scope === 'school', '资源学校归属不一致');
      rows.push(q);
    }
    if (rows.length === r.total) break;
    requireOk(rows.length < r.total && r.items.length, '资源列表发生变化，请刷新');
  }
  requireOk(new Set(rows.map((q) => q.id)).size === rows.length, '资源列表重复，请刷新');
  return { rows, nodes };
}
function pictures(...values) {
  return [
    ...new Set(
      values.flat(2).flatMap((v) => {
        const src = v?.url || v?.src || v;
        if (typeof src !== 'string') return [];
        if (/^https:\/\/\S+$/i.test(src)) return [src];
        return Array.from(src.matchAll(/<img\b[^>]*?\bsrc=["'](https:\/\/[^"']+)["']/gi), (m) => m[1]);
      }),
    ),
  ];
}
function batches(papers, choices) {
  return papers.map(({ draftId, title, questions }) => {
    const chosen = choices?.[draftId];
    const exclude =
      typeof chosen === 'boolean'
        ? chosen
        : /练习|变式|举一反三/.test(title)
          ? false
          : /卷|检测|考试|期中|期末|检查|月考|测试|测验|调研|模拟|真题/.test(title)
            ? true
            : null;
    return { draftId, title: title || '未命名批次', count: questions.length, exclude };
  });
}

// The resources tree is edition-scoped. Only hydrate IDs already in this school's live bank.
async function hydrate(nodes, rows, directory) {
  const missing = [...new Set(rows.map((q) => String(q.knowledge_id)))].filter(
    (id) => /^\d+$/.test(id) && !readable(nodes.get(id)?.name),
  );
  for (let i = 0; i < missing.length; i += 80) {
    const ids = missing.slice(i, i + 80);
    try {
      for (const n of await directory(ids)) {
        if (ids.includes(String(n.id)) && readable(n.name)) nodes.set(String(n.id), n);
      }
    } catch {
      // Keep readable question labels when the directory is temporarily unavailable.
      return '知识点目录读取失败，部分名称仅依据本校题目，请刷新核对';
    }
  }
}
async function readBank(call, ctx, school, { subject, edition = '沪教版', action }, papers, batchList) {
  const { rows, nodes } = await resources(call, 'questions', school, edition);
  const live = new Set(
    rows
      .filter(
        (q) =>
          !q.deleted_at &&
          q.status !== 'deleted' &&
          q.question_payload?.content_status !== 'draft' &&
          subjectOf(q.subject) === subjectOf(subject),
      )
      .map((q) => q.id),
  );
  ctx.directoryWarning = await hydrate(
    nodes,
    rows.filter((q) => live.has(q.id)),
    ctx.directory,
  );
  const seen = new Set();
  // Preserve each batch control, but count overlaps once, giving excluded papers priority.
  const order = batchList.map((b, i) => ({
    b,
    ids: new Set(papers[i].questions.filter((q) => live.has(q.id)).map((q) => q.id)),
  }));
  order.sort(
    (a, b) => Number(b.b.exclude === true) - Number(a.b.exclude === true) || b.ids.size - a.ids.size,
  );
  for (const { b, ids } of order) {
    b.count = ids.size;
    b.uniqueCount = 0;
    for (const id of ids)
      if (!seen.has(id)) {
        seen.add(id);
        b.uniqueCount++;
      }
  }
  const titles = new Map();
  if (action !== 'summary') {
    // Local batch decisions are separate from actual exam references.
    for (const paper of (await resources(call, 'papers', school, edition)).rows) {
      if (!paper.question_count && !paper.questions) continue;
      const r = await call('exam-preview', { id: paper.id });
      requireOk(
        Array.isArray(r.links) && r.links.length >= (paper.question_count || 0),
        '试卷题目关联不完整',
      );
      for (const link of r.links) {
        const id = link.problem_id || link.question_id || link.quiz_question_id;
        requireOk(id, '无法识别试卷题目编号');
        titles.set(id, [...(titles.get(id) || []), paper.title || '未命名试卷']);
      }
    }
  }
  const byQuestion = new Map();
  papers.forEach((paper, i) => {
    for (const { id } of paper.questions) byQuestion.set(id, [...(byQuestion.get(id) || []), batchList[i]]);
  });
  return labelTopics(
    rows
      .filter(
        (q) =>
          subjectOf(q.subject) === subjectOf(subject) &&
          q.knowledge_id &&
          q.status !== 'deleted' &&
          q.question_payload?.content_status !== 'draft' &&
          !q.deleted_at,
      )
      .map((q) => {
        const p = q.question_payload || {},
          source = p.source || {};
        const topic = String(q.knowledge_id),
          node = nodes.get(topic);
        let chapter = Array.isArray(node?.path) ? readable(node.path.at(-2)) : '',
          parent = node,
          grade = gradeOf(node?.path) || gradeOf(q.grade);
        for (let depth = 0; parent && depth < 16; depth++) {
          grade ||= gradeOf(parent.name);
          if (
            parent !== node &&
            !chapter &&
            (parent.type === 'chapter' ||
              /^(第.+[章单元]|Unit |Lesson )/i.test(parent.name) ||
              /上学期|下学期|全册/.test(nodes.get(String(parent.parent_id))?.name))
          )
            chapter = readable(parent.name);
          parent = nodes.get(String(parent.parent_id));
        }
        const local = byQuestion.get(q.id) || [];
        const hints = [
          ...(titles.get(q.id) || []),
          ...(local.length
            ? []
            : [
                q.paper_title,
                q.exam_title,
                p.paperTitle,
                p.paper_title,
                source.paperTitle,
                source.paper_title,
                source.exam_title,
                source.title,
                p.source_paper_title,
                q.source_paper_title,
              ]),
        ];
        if (
          q.exam_id ||
          q.source_exam_id ||
          q.paper_id ||
          p.examId ||
          p.paperId ||
          (!local.length && (p.originalNo || p.original_no)) ||
          source.exam_id ||
          source.paper_id ||
          (!local.length && /试卷|原卷|真题/.test(q.source || ''))
        )
          hints.push('试卷原题');
        let raw = q.options;
        if (typeof raw === 'string') {
          try {
            raw = JSON.parse(raw);
          } catch {
            raw = [raw];
          }
        }
        const options = Object.entries(raw || {}).map(
          ([k, v], i) =>
            (Array.isArray(raw) ? String.fromCharCode(65 + i) : k) +
            '. ' +
            text(v?.text ?? v?.content ?? (typeof v === 'object' ? '' : v)),
        );
        const parts = (q.parts?.length ? q.parts : p.parts || []).map((x) =>
          text(x.content || x.stem || x.prompt),
        );
        const stem = text(q.content);
        return {
          id: q.id,
          topic,
          difficulty: difficulty(q.classification?.difficulty ?? q.difficulty ?? p.difficulty),
          rawName: readable(node?.name) || [q.knowledge_points].flat().map(readable).find(Boolean) || '',
          chapter,
          grade: grade || q.grade || '未标年级',
          stem,
          images: pictures(q.images, q.image_urls, q.image_url, p.images, q.content),
          optionImages: Object.entries(raw || {}).map(([k, v]) =>
            pictures(
              v?.images,
              v?.image,
              v?.image_url,
              v?.imageUrl,
              v?.text ?? v?.content ?? v,
              q.option_images?.[k],
              p.option_images?.[k],
            ),
          ),
          batchExcluded: local.some((b) => b.exclude !== false),
          batchTitles: local.map((b) => b.title),
          options,
          parts,
          scene: p.scenario || p.material_id || p.passage || '',
          auto: automatic({ ...q, options: raw }),
          type: q.type,
          paper: [...new Set(hints.filter(Boolean))].join('、'),
        };
      })
      .filter((q) => q.stem),
  );
}
async function assignments(call, school, studentId, edition) {
  const { rows } = await resources(call, 'homework', school, edition);
  return rows
    .filter(
      (h) =>
        +h.engine === 2 &&
        h.status !== 'deleted' &&
        !h.deleted_at &&
        (h.publish_type !== 'targeted' || h.assigned_to?.includes(studentId)),
    )
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}
async function readHistory(call, list, studentId, bank, names) {
  const lookup = new Map(bank.map((q) => [q.id, q])),
    records = [];
  for (const h of list) {
    if (h.status === 'draft') continue;
    const roster = await call(v2 + '/' + h.id + '/roster');
    const row = roster.students.find((x) => x.student_id === studentId);
    if (!row) continue;
    const record = {
      title: h.title,
      id: h.id,
      items: [],
      daily: isDaily(h) && one(h, studentId),
      time: h.created_at,
    };
    records.push(record);
    if (!row.current_attempt_id || !['submitted', 'graded'].includes(row.submission_status)) {
      if (
        record.daily &&
        h.status === 'published' &&
        !['submitted', 'graded', 'reset'].includes(row.submission_status)
      )
        record.outstanding = true;
      // Reserve outstanding assignments, without treating resets as incorrect.
      if (
        h.status === 'published' &&
        !row.current_attempt_id &&
        !row.attempt_count &&
        Date.parse(h.due_date) > Date.now()
      )
        record.reserved = (h.homework_items || []).filter((i) => !i.archived_at).map((i) => i.question_id);
      continue;
    }
    const r = await call(v2 + '/attempts/' + row.current_attempt_id);
    requireOk(
      r.attempt?.student_id === studentId &&
        r.attempt.homework_id === h.id &&
        r.attempt.id === row.current_attempt_id,
      '作答已变化，请刷新',
    );
    if (!['submitted', 'graded'].includes(r.attempt.status)) continue;
    record.time = r.attempt.submitted_at || record.time;
    record.attemptId = r.attempt.id;
    record.finalScore = r.attempt.final_score;
    for (const item of [...r.items].sort((a, b) => a.order_index - b.order_index)) {
      if (item.archived_at || !item.question_id) continue;
      const q = lookup.get(item.question_id);
      const result = r.results?.find((x) => x.item_id === item.id);
      const score = result?.score,
        max = result?.max_score ?? item.score;
      const right =
        score == null || score === '' || !(+max > 0) || !Number.isFinite(+score) ? null : +score >= +max;
      const detail = record.daily
        ? feedbackItem(
            r.attempt,
            item,
            q,
            { right, score: +score, max: +max },
            record.items.length + 1,
            names,
          )
        : undefined;
      record.items.push({ id: item.question_id, topic: q?.topic, name: q?.name, right, detail });
    }
  }
  return records.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
}
function dailyRows(list, id) {
  return list.filter((h) => isDaily(h) && one(h, id));
}
function checkDraft(detail, input, body) {
  const h = detail.homework;
  requireOk(
    h?.status === 'draft' &&
      h.subject === body.homework.subject &&
      h.title === body.homework.title &&
      detail.items.every((item, i) => Number(item.score) === body.items[i]?.score) &&
      h.class_id === input.classId &&
      one(h, input.studentId) &&
      Date.parse(h.due_date) === Date.parse(input.dueDate) &&
      same(
        detail.items.map((i) => i.question_id),
        input.picks,
      ),
    '草稿与本次预览不一致，请在作业管理中核对',
  );
}
async function prepare(call, ctx, cls, student, input) {
  const { studentId, classId, edition = '沪教版', subject } = input;
  requireOk(subject && ['沪教版', '浙教版'].includes(edition), '请确认学科及教材');
  const list = await assignments(call, cls.schoolId, studentId, edition);
  const daily = dailyRows(list, studentId);
  const today = daily.filter((h) => day(h.created_at) === day());
  const papers = localPapers(ctx.store, ctx.userId, classId);
  let batchList = batches(papers, input.batchChoices);
  const feedbackMode = input.action === 'summary' || input.action.startsWith('feedback');
  const bank = await readBank(
    call,
    ctx,
    cls.schoolId,
    feedbackMode ? { ...input, action: 'summary' } : input,
    papers,
    batchList,
  );
  batchList = batchList.filter((b) => b.count > 0);
  const privateNames = [
    student.name,
    student.full_name,
    student.username,
    student.account,
    student.email,
    student.email?.split('@')[0],
    student.phone,
    cls.schoolName,
    cls.campusName,
    student.school_name,
    student.campus_name,
  ];
  if (feedbackMode && ctx.panel && !cls.schoolName) {
    const directory = await call('school-library');
    const school = directory.schools?.find((x) => x.id === cls.schoolId);
    if (school?.name && school.name !== '学校') privateNames.push(school.name);
    else throw Error('未能核实本校名称，请重新选择班级后再生成反馈');
  }
  ctx.names = privateNames.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim());
  const records = await readHistory(
    call,
    feedbackMode
      ? daily.filter((h) => h.class_id === classId && (!input.homeworkId || input.homeworkId === h.id))
      : list,
    studentId,
    bank,
    ctx.names,
  );
  const { events, unbound, unmatched } = reportHistory(ctx, input, bank);
  const reports = records
    .filter(
      (r) =>
        r.daily &&
        r.attemptId &&
        r.items.length &&
        daily.some(
          (h) => h.id === r.id && h.class_id === classId && subjectOf(h.subject) === subjectOf(subject),
        ),
    )
    .reverse()
    .map((r) => ({
      id: r.id,
      title: cleanTopic(safeFeedback(r.title, ctx.names)) || r.title.match(/^每日练习\s*\d+/)?.[0],
      grade: gradeOf(cls.name) || gradeOf(bank.find((q) => q.id === r.items[0]?.id)?.grade),
      ...feedback(r, events),
    }));
  if (input.action === 'summary')
    return {
      reports: ctx.panel
        ? reports.map((r) => ({
            ...r,
            rows: r.rows.map(({ number, right, original, answer, name, related }) => ({
              number,
              right,
              original,
              answer,
              name,
              related,
            })),
          }))
        : reports.map(({ id, title, correct, score, total, complete }) => ({
            id,
            title,
            correct,
            score,
            total,
            complete,
          })),
    };
  if (feedbackMode) {
    requireOk(ctx.panel && input.homeworkId, '请在面板选择练习');
    requireOk(
      !['feedbackText', 'feedbackExport'].includes(input.action) || input.confirm === true,
      '请老师先核对并确认',
    );
    return pageFeedback(
      ctx,
      { ...input, subject: subjectOf(subject) },
      reports.find((r) => r.id === input.homeworkId),
    );
  }
  const reserved = new Set(records.flatMap((r) => r.reserved || []));
  const available = bank.filter((q) => !reserved.has(q.id));
  const grade = gradeOf(cls.name) || '请选择年级对应的知识点';
  const timeline = [...records, ...events].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const plan = recommend(bank, timeline, { ...input, grade }, reserved);
  // Only the exact single-student draft can be resumed. A changed draft must be reviewed again.
  let resume;
  const draft = today.find(
    (h) => h.status === 'draft' && h.created_by === ctx.userId && h.class_id === classId,
  );
  if (draft && input.action === 'suggest' && subjectOf(draft.subject) === subjectOf(subject)) {
    const detail = await call(v2 + '/' + draft.id);
    const picks = detail.items.map((i) => i.question_id);
    const topics = [...new Set(picks.map((id) => available.find((q) => q.id === id)?.topic))];
    if (topics.every(Boolean)) resume = { picks, topics, count: picks.length, dueDate: draft.due_date };
  }
  const n = daily.filter((h) => h.status !== 'draft').length + 1;
  const names = [...new Set(plan.selected.map((t) => simpleTopic(t.name)))];
  const prefix = '每日练习 ' + n + ' · ';
  const custom = input.titleSuffix;
  const suffix =
    custom == null
      ? names.length > 2
        ? names[0] + '等 ' + names.length + ' 个知识点'
        : names.join('、')
      : cleanTopic(String(custom));
  if (custom != null)
    requireOk(suffix && suffix.length <= 75 && !/每日练习|[\r\n]/.test(suffix), '请填写简短标题，保留原编号');
  const title = prefix + suffix;
  const points = input.points ?? 5;
  requireOk(Number.isInteger(points) && points > 0 && points <= 100, '每题分值须为 1–100 的整数');
  const view = {
    ...plan,
    unbound,
    unmatched,
    emptyHistory: !events.length && !plan.topics.some((t) => t.wrong),
    outstanding: records
      .filter(
        (r) =>
          r.outstanding &&
          list.some(
            (h) => h.id === r.id && h.class_id === classId && subjectOf(h.subject) === subjectOf(subject),
          ),
      )
      .map((r) => '练习 ' + r.title.match(/每日练习\s*(\d+)/)[1] + ' 还没提交'),
    batches: batchList,
    warning: [ctx.directoryWarning, papers.length ? '' : '无法识别试卷原题，请核对']
      .filter(Boolean)
      .join('；'),
    resume,
    prefix,
    suffix,
    points,
    title,
    student: student.full_name,
    group: cls.name,
    dueDate: input.dueDate,
    receivers: 1,
    reports: reports.map(({ id, title, summary }) => ({ id, title, summary })),
    existing: today.map((h) => ({ id: h.id, status: h.status, title: h.title })),
  };
  if (input.action !== 'preview') return view;
  requireOk(
    batchList.every((b) => b.exclude !== null),
    '请先选择是否排除未分类的录入批次',
  );
  guardTitle(title, subject);
  requireOk(!plan.gaps.length, '题目不足，请检查缺口');
  requireOk(Date.parse(input.dueDate) > Date.now(), '请选择未来的截止时间');
  requireOk(
    today.length <= 1 && today.every((h) => h.status === 'draft' && h.created_by === ctx.userId),
    '今天已经布置过每日练习，请勿重复创建',
  );
  const caps = await call(v2);
  requireOk(
    caps.enabled && caps.can_create && caps.answer_reveal_enabled,
    '当前账号无法创建或设置提交后公布',
  );
  const body = buildHomeworkBody({
    classId,
    subject,
    title,
    dueDate: input.dueDate,
    publishType: 'targeted',
    assignedTo: [studentId],
    items: plan.picks.map((q) => ({ questionId: q.id, score: points })),
    status: 'draft',
  });
  const fixed = { ...input, topics: plan.selected.map((t) => t.id), picks: plan.picks.map((q) => q.id) };
  if (today.length) checkDraft(await call(v2 + '/' + today[0].id), fixed, body);
  const proof = {
    body,
    student: student.full_name,
    group: cls.name,
    school: cls.schoolId,
    picks: plan.picks,
    date: day(),
    draft: today[0]?.id,
  };
  return { view, proof, fixed };
}
async function publish(call, ctx, cls, student, prior) {
  const { proof, fixed } = prior;
  const fresh = await prepare(call, ctx, cls, student, fixed);
  requireOk(same(proof, fresh.proof), '预览已变化，请重新确认');
  let id = proof.draft;
  try {
    if (!id) {
      const result = await call(v2, null, 'POST', proof.body);
      id = result.homework_id || result.homework?.id || result.id;
      requireOk(id, '未返回作业编号');
    }
    const path = v2 + '/' + id;
    const detail = await call(path);
    checkDraft(detail, fixed, proof.body);
    await call(path + '/answers', null, 'PUT', { answer_reveal: 'on_submit' });

    const current = await assignments(call, cls.schoolId, fixed.studentId, fixed.edition || '沪教版');
    const today = dailyRows(current, fixed.studentId).filter((h) => day(h.created_at) === day());
    requireOk(today.length === 1 && today[0].id === id && day() === proof.date, '当日作业已变化');
    const beforePublish = await call(path);
    checkDraft(beforePublish, fixed, proof.body);
    requireOk(
      same(
        beforePublish.items.map((i) => i.id),
        detail.items.map((i) => i.id),
      ),
      '草稿题项发生变化',
    );
    const settings = await call(path + '/answers');
    requireOk(settings.answer_reveal === 'on_submit', '提交后公布未生效');
    const body = {
      homework: { ...proof.body.homework, status: 'published' },
      items: proof.body.items.map((i, k) => ({ ...i, id: detail.items[k].id })),
    };
    await call(path, null, 'PATCH', body);
    const saved = await call(path);
    requireOk(
      saved.homework?.status === 'published' &&
        one(saved.homework, fixed.studentId) &&
        (await call(path + '/answers')).answer_reveal === 'on_submit',
      '发布结果需要核实',
    );
    return { id, title: body.homework.title, receivers: 1, status: 'published' };
  } catch (error) {
    throw Error(
      (id ? '作业编号 ' + id + '，请核对状态，未发布的草稿已保留' : '创建结果未确认，请刷新核对草稿') +
        '。' +
        error.message,
    );
  }
}
export async function dailyPractice(service, input, panel = false) {
  requireOk(
    (panel
      ? [
          'suggest',
          'summary',
          'preview',
          'publish',
          'subjects',
          'linkReport',
          'feedbackText',
          'feedbackDraft',
          'feedbackPreview',
          'feedbackExport',
        ]
      : ['suggest', 'summary']
    ).includes(input.action),
    '请从教师面板预览确认',
  );
  const { host, token, userId } = await service.requireTeacher();
  const ctx = {
    userId,
    panel,
    store: service.paperIntake.store,
    llm: service.feedbackModel,
    directory: (ids) =>
      requestJson({
        base: restBase(host),
        pathname: '/knowledge_tree',
        token,
        apikey: true,
        params: { select: 'id,name,parent_id,type,path', id: 'in.(' + ids.join(',') + ')' },
      }),
  };
  const call = async (path, params, method = 'GET', body) => {
    const r = await requestJson({
      base: host === DEFAULT_HOSTS.teach ? DEFAULT_HOSTS.tiku : host,
      pathname: '/api/teacher/' + path,
      params: params || {},
      method,
      token,
      body,
    });
    requireOk(r && r.ok !== false && r.success !== false, r?.error || '教师接口返回异常');
    return r;
  };
  const writing = input.action === 'publish';
  const prior = previews.get(input.previewId);
  if (writing) {
    requireOk(
      panel && input.confirm === true && prior?.userId === userId && prior.expires > Date.now(),
      '请在教师面板重新预览确认',
    );
    previews.delete(input.previewId);
    input = prior.fixed;
  }
  const { classId, studentId } = input;
  requireOk(
    typeof classId === 'string' &&
      !!classId &&
      (input.action === 'subjects' || (typeof studentId === 'string' && !!studentId)),
    '请选择班级和一名学生',
  );
  const cls = await service.assertClassUsable(host, token, userId, classId);
  requireOk(cls.schoolId, '班级没有学校归属');
  if (input.action === 'subjects') {
    const named = new Set(cls.name?.match(/数学|英语|语文|物理|化学|信息科技/g) || []);
    const direct = subjectOf(cls.subject) || (named.size === 1 ? [...named][0] : '');
    if (direct) return { subject: direct };
    const ids = new Set(localPapers(ctx.store, userId, classId).flatMap((p) => p.questions.map((q) => q.id)));
    const { rows } = await resources(call, 'questions', cls.schoolId, input.edition || '沪教版');
    const found = new Set(
      rows
        .filter(
          (q) =>
            (q.class_id === classId || ids.has(q.id)) &&
            !q.deleted_at &&
            q.status !== 'deleted' &&
            q.question_payload?.content_status !== 'draft',
        )
        .map((q) => subjectOf(q.subject))
        .filter(Boolean),
    );
    return { subject: found.size === 1 ? [...found][0] : '' };
  }
  const student = (await service.paperIntake.listClassStudentsRemote(host, token, classId)).find(
    (s) => s.id === studentId,
  );
  requireOk(student && studentId, '请指定一名在班学生');
  if (input.action === 'linkReport') return linkReport(ctx, input);
  if (writing) {
    requireOk(!locks.has(studentId), '正在发布，请勿重复点击');
    locks.add(studentId);
    try {
      return await publish(call, ctx, cls, student, prior);
    } finally {
      locks.delete(studentId);
    }
  }
  const result = await prepare(call, ctx, cls, student, input);
  if (input.action !== 'preview') return result;
  requireOk(panel, '仅教师面板可发起确认');
  for (const [id, p] of previews) if (p.expires <= Date.now() || p.userId === userId) previews.delete(id);
  const previewId = randomUUID();
  previews.set(previewId, { proof: result.proof, fixed: result.fixed, userId, expires: Date.now() + 600000 });
  const timer = setTimeout(() => previews.delete(previewId), 600000);
  timer.unref?.();
  return { ...result.view, previewId };
}

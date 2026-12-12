import { buildQuestionRefs } from './api.js';
import { WeeklyError } from './http.js';

function check(ok, message) {
  if (!ok) throw new WeeklyError(message, { code: 'INVALID_ENGLISH_REVIEW', status: 400 });
}

const lines = value => (Array.isArray(value) ? value : [value]).filter(Boolean).join(' · ');
const list = (values = []) => '<ul>' + values.map(v => '<li>' + v + '</li>').join('') + '</ul>';

function teacherGuide(guide = {}) {
  const fields = { ask: '提问', expectedAnswer: '预期回答', wrongReason: '常见错因', followUp: '追问', boardPlan: '板书', rubric: '批阅要点' };
  return Object.entries(fields).filter(([key]) => guide[key]).map(([key, label]) =>
    '<div><b>' + label + '</b>　' + lines(guide[key]) + '</div>').join('');
}

function familyTable(rows) {
  return '<table class="er-words"><thead><tr><th>单词与音标</th><th>词性与变化</th><th>搭配与例句</th><th>辨析与纠错</th></tr></thead><tbody>' +
    rows.map(w => '<tr><td><strong>' + w.en + '</strong><small>' + (w.ph || w.phonetic || '') + '</small>' + (w.cn || '') +
      '</td><td>' + (w.partOfSpeech || '') + '<div>' + lines(w.forms) + '</div></td><td>' + lines(w.collocations) +
      '<div>' + (w.example || '') + '</div></td><td>' + lines(w.contrastPairs) +
      (w.commonError ? '<div class="er-error">易错 · ' + w.commonError + '</div>' : '') + '</td></tr>').join('') +
    '</tbody></table>';
}

function evidence(item, passages) {
  const matches = item.sentenceId ? passages.filter(p => p.sentenceId === item.sentenceId && p.passageId === item.passageId) : [];
  check(!item.sentenceId || matches.length === 1, '精读句子编号必须唯一对应一条听读原文');
  const [original] = matches;
  const en = item.en || original?.en;
  check(en && (!original || original.en === en), '精读原句缺失或与听读原文不一致');
  const span = item.evidenceSpan;
  check(!span || en.includes(span), '阅读证据必须逐字出现在原句中');
  const start = span ? en.indexOf(span) : -1;
  const highlighted = span ? en.slice(0, start) + '<mark>' + span + '</mark>' + en.slice(start + span.length) : en;
  const analysis = (item.reasoning || '') + (item.distractorNotes?.length ? '<b>排除干扰项</b>' + list(item.distractorNotes) : '');
  return {
    en, cn: item.cn || original?.cn, audioUrl: item.audioUrl || original?.audioUrl,
    structure: item.structure, inlineCheck: item.inlineCheck,
    question: item.question, highlighted, analysis,
  };
}

const studyFields = ['words', 'vocabCards', 'passage', 'passageParagraphs', 'grammarSlides', 'closeReading',
  'reciteLines', 'sentences', 'quickChecks', 'quickCheck', 'examples', 'example', 'summaryWriting', 'wordFamilies', 'writingTasks'];

function page(id, tag, title, html) {
  return { id, type: 'english-review', audience: 'both', stage: 'study', seg: tag, tag, title, html };
}

// Author input is plain text. Only this module creates markup for review-specific fields.
export function buildEnglishReview(input, build, escape) {
  check(typeof input.title === 'string' && input.title.trim(), '请填写英语复习课标题');
  check(!input.slides?.length, '单元复习请用 stages 编排，不能混用 slides');
  const grouped = input.stages != null;
  if (grouped) check(!studyFields.some(k => input[k] != null), '使用 stages 时请将教学内容放入相应阶段');
  const stages = grouped ? input.stages : [{ ...input, minutes: input.classMinutes || 90 }];
  check(Array.isArray(stages) && stages.length, '请至少提供一个复习阶段');
  check(stages.every(s => typeof s?.title === 'string' && s.title.trim()), '每个复习阶段需要标题');
  const minutes = stages.map(s => s.minutes ?? s.duration_minutes);
  check(minutes.every(m => Number.isSafeInteger(m) && m > 0), '每阶段需提供正整数分钟数 minutes');
  const total = minutes.reduce((a, b) => a + b, 0);
  check(!input.classMinutes || input.classMinutes === total, '各阶段分钟数之和与 classMinutes 不符');
  const clean = value => {
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
    return typeof value === 'string' ? escape(value) : value;
  };
  const frame = clean(Object.fromEntries(['title','headerTitle','coverGoal','badgeList','lessonLabel','conclusions',
    'entranceExam','exitExam','nextTasks'].map(key => [key, input[key]])));
  const result = build({ ...frame, preset: 'eng', classMinutes: total,
    coverGoal: frame.coverGoal || '按专题梳理易错点，用原文证据和自己的表达检验理解。',
    conclusions: frame.conclusions || stages.map(s => escape(s.title)) });
  const { course, warnings } = result;
  course.lessonKind = 'unit_review';
  const cover = course.slides[0];
  const flow = stages.map((s, i) => ({ num: i + 1, title: escape(s.title), desc: minutes[i] + ' 分钟' }));
  cover.studentFlow = cover.teacherFlow = flow;
  const body = [];
  const questions = [];
  const destinations = new Map();
  for (const [i, raw] of stages.entries()) {
    const id = raw.id || 'stage-' + (i + 1);
    check(typeof id === 'string' && !destinations.has(id) && raw.title?.trim(), '复习阶段需有标题，id 不得重复');
    const s = clean(Object.fromEntries([...studyFields, 'audioUrl','passageCheck','closeReadingChecks','teacherGuide',
      'teacherNote','title','wordTip','passageTeacherNote','wordsTeacherNote','sentencesTeacherNote','reciteTeacherNote']
      .map(key => [key, raw[key]])));
    const prefix = 'unit-' + (i + 1) + '-';
    const pages = [];
    const { wordFamilies: families = [], writingTasks = [], ...standard } = s;
    check(Array.isArray(families) && families.every(w => w.en?.trim()), '词形表每行都需要 en');
    if (families.length && !standard.words && !standard.vocabCards) {
      standard.words = families.map(({ en, cn, ph, phonetic, audioUrl, emoji }) => ({ en, cn, ph, phonetic, audioUrl, emoji }));
    }
    for (let row = 0; row < families.length; row += 6) {
      pages.push(page('families-' + row, '词形与用法', s.title + ' · 词形辨析 ' + (row / 6 + 1), familyTable(families.slice(row, row + 6))));
    }
    if (s.closeReading) standard.closeReading = s.closeReading.map(item => evidence(item, s.passageParagraphs || []));
    const part = build({ ...standard, preset: 'eng' });
    warnings.push(...part.warnings);
    for (const slide of part.course.slides.filter(p => p.audience === 'both' && p.type !== 'cover')) {
      if (slide.type === 'sentences' && slide.sentences.length > 4) {
        for (let n = 0; n < slide.sentences.length; n += 4) {
          pages.push({ ...slide, id: 'patterns-' + n, title: s.title + ' · 句型 ' + (n / 4 + 1), sentences: slide.sentences.slice(n, n + 4) });
        }
      } else pages.push(slide);
    }
    check(Array.isArray(raw.questions ?? []) && Array.isArray(writingTasks), 'questions 和 writingTasks 必须是数组');
    const refs = [...(raw.questions || [])];
    for (const [n, task] of writingTasks.entries()) {
      check(task.prompt?.trim() && Number.isSafeInteger(task.minWords ?? 30) && (task.minWords ?? 30) > 0, '写作需有题目并设置正整数词数');
      const original = raw.writingTasks[n];
      if (original.questionId) refs.push({ questionId: original.questionId, responseMode: 'short_text' });
      const scaffold = (task.tenseGuide ? '<p><b>时态</b>　' + task.tenseGuide + '</p>' : '') +
        (task.outline?.length ? '<b>写作提纲</b>' + list(task.outline) : '') +
        (task.sentenceFrames?.length ? '<b>可用句型</b>' + list(task.sentenceFrames) : '');
      pages.push({ id: 'write-' + n, stage: 'study', audience: 'both', type: 'summary-writing',
        seg: '写作 ' + (n + 1), tag: task.genre || '写作训练', title: task.title || s.title + ' · 写作 ' + (n + 1),
        source: '本页仅作草稿，离开课件后不保存。正式提交和批阅结果请到课次任务查看。',
        prompt: task.prompt, scaffold, keywords: task.keywords, checklist: task.checklist, minWords: task.minWords ?? 30,
        modelAnswer: task.modelAnswer, teacherNote: teacherGuide(task) });
    }
    const evidenceTargets = new Map();
    for (const [index, item] of (raw.closeReading || []).entries()) {
      if (!item.questionRef) continue;
      check(refs.some(q => q.questionId === item.questionRef), '精读关联题不在本阶段 questions 内');
      const target = pages.find(p => p.type === 'close-reading' && p.startIndex <= index + 1 && index + 1 < p.startIndex + p.items.length);
      const links = evidenceTargets.get(item.questionRef) || [];
      links.push('<button type="button" data-review-target="' + prefix + target.id + '">回看第 ' + (index + 1) + ' 句</button>');
      evidenceTargets.set(item.questionRef, links);
    }
    if (refs.length) {
      const labels = { single_choice: '单选', multiple_choice: '多选', judge: '判断', short_text: '书面作答' };
      const tasks = refs.map(q => {
        check(Object.hasOwn(labels, q.responseMode) && typeof q.questionId === 'string', '正式题需提供题库 questionId 和作答方式 responseMode');
        questions.push({ questionId: q.questionId.trim(), responseMode: q.responseMode });
        return '第 ' + questions.length + ' 题 · ' + labels[q.responseMode] + '　' + escape(q.knowledge || raw.title) + (evidenceTargets.get(q.questionId) || []).join('');
      });
      pages.push(page('practice', '配套练习', s.title + ' · 正式题组',
        '<p>请在 Learn 本课侧栏按序作答，提交和批阅状态以平台记录为准。</p>' + list(tasks)));
    }
    check(pages.length, '阶段缺少可用内容 · ' + raw.title);
    const label = (i + 1) + ' · ' + s.title + '　' + minutes[i] + ' 分钟';
    destinations.set(id, { target: prefix + pages[0].id, label });
    for (const p of pages) {
      p.id = prefix + p.id;
      p.seg = label;
      p.teacherNote = [teacherGuide(s.teacherGuide), s.teacherNote, p.teacherNote].filter(Boolean).join('<br>');
      body.push(p);
    }
  }
  if (questions.length) {
    check(Array.isArray(input.candidateIds), '请先从题库获取候选题并传入 candidateIds');
    const binding = { subject: 'english', questions, candidateIds: input.candidateIds };
    buildQuestionRefs(binding);
    result.suggestedBinding = binding;
    warnings.push('题组仅为第③步绑题建议，发布前请核对题序与作答方式。');
  }
  const jump = key => {
    const dest = destinations.get(key);
    check(dest, '复习安排引用了不存在的阶段');
    return '<button type="button" data-review-target="' + dest.target + '">' + dest.label + ' ↗</button>';
  };
  const schedule = [['day1', '次日', '遮住笔记，回忆昨天最容易错的搭配和句型。'],
    ['day7', '第 7 天', '重读证据，独立复述规则，再改写一次自己的答案。']];
  const cards = schedule.map(([key, title, fallback]) => {
    const day = input.reviews?.[key] || {};
    check(day.stageIds == null || (Array.isArray(day.stageIds) && day.stageIds.length), '复习安排需要有效的阶段列表');
    return '<section><h3>' + title + '</h3><p>' + escape(day.prompt || fallback) + '</p>' +
      (day.stageIds || [...destinations.keys()]).map(jump).join('') + '</section>';
  });
  body.push(page('review-days', '间隔复习', '带着问题再回来', '<div class="er-days">' + cards.join('') + '</div>'));
  course.slides.splice(2, 0, ...body);
  return result;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCourseSpec, renderCoursewarePair } from '../lib/courseware-v2.js';
import { WeeklyService } from '../lib/service.js';

const sample = () => JSON.parse(readFileSync(new URL('../docs/english-unit-review.json', import.meta.url), 'utf8'));
const slidesOf = html => JSON.parse(html.match(/const COURSE = (.*);/)[1]).slides;

test('正式英语课和新概念课不混入示例，裸预设保留演示', () => {
  for (const preset of ['eng','nce']) {
    const demo = buildCourseSpec({ preset }).course;
    const real = buildCourseSpec({ preset, title: 'My Talk', passage: 'I am ready.' }).course;
    assert.ok(demo.slides.some(s => s.type === 'word-cards'));
    assert.deepEqual(real.slides.map(s => s.type), ['cover','teacher-exam','text-listen','teacher-exam','student-handoff']);
    assert.doesNotMatch(JSON.stringify(real), /honeybees|eagle/);
    assert.match(renderCoursewarePair({ preset, title: 'My Talk' }).warnings.join(), /没有提供/);
  }
});

test('教学节奏、师生隔离、原句证据、独立写作和复习定位', () => {
  const spec = sample();
  spec.stages[2].passageParagraphs[0].teacherNote = '仅供教师';
  const pair = renderCoursewarePair(spec);
  assert.deepEqual(pair.warnings, []);
  assert.deepEqual([pair.studentSlideCount,pair.teacherSlideCount], [12,13]);
  assert.doesNotMatch(pair.studentHtml, /仅供教师|两个动作形成对照|删掉 a deep|昨天做了什么/);
  assert.match(pair.teacherHtml, /两个动作形成对照/);
  assert.match(pair.teacherHtml, /删掉 a deep/);
  for (const html of [pair.studentHtml, pair.teacherHtml]) {
    const slides = slidesOf(html);
    assert.equal(slides[0].studentFlow.length, 4);
    assert.equal(new Set(slides.map(s => s.id)).size, slides.length);
    const reading = slides.find(s => s.type === 'close-reading').items[0];
    assert.match(reading.highlighted, /<mark>My hands shook<\/mark>/);
    assert.doesNotMatch(reading.en, /mark/);
    assert.match(reading.analysis, /没有冲突/);
    assert.deepEqual(slides.filter(s => s.type === 'summary-writing').map(s => s.minWords), [20,16]);
    const last = slides.find(s => s.id === 'review-days');
    const jumps = [...last.html.matchAll(/data-review-target="([^"]+)"/g)];
    assert.equal(jumps.length, 4);
    for (const [,id] of jumps) assert.ok(slides.some(s => s.id === id));
  }
});

test('长课件按词形、词卡和句型分页，保留缺音标提示及纯文本转义', () => {
  const pair = renderCoursewarePair({preset:'eng', lessonKind:'unit_review', title:'Review',
    wordFamilies: Array.from({length: 13}, (_,i) => ({en:'word'+i, example:'<img onerror=oops>'})),
    sentences: Array.from({length: 9}, (_,i) => ({en:'Sentence '+i}))});
  const pages = slidesOf(pair.studentHtml);
  assert.equal(pair.missingPhonetics.length,13);
  assert.deepEqual(pages.filter(p => p.type === 'word-cards').map(p => p.words.length), [6,6,1]);
  assert.deepEqual(pages.filter(p => p.type === 'sentences').map(p => p.sentences.length), [4,4,1]);
  assert.equal(pages.filter(p => p.id.includes('families')).length,3);
  assert.match(pages[1].html, /&lt;img onerror=oops&gt;/);
});

test('正式题按阶段出绑题建议，拒绝重复或非候选题，预览不写草稿', async () => {
  const spec = sample();
  spec.stages[0].questions = [{questionId:'practice-A', responseMode:'single_choice', knowledge:'动词'}];
  spec.stages[3].writingTasks[0].questionId = 'essay-B';
  spec.candidateIds = ['practice-A','essay-B'];
  const service = new WeeklyService();
  service.putDraftSection = () => assert.fail('unexpected write');
  const result = await service.generateCoursewareV2(spec);
  assert.equal(result.savedToDraft, false);
  assert.deepEqual(result.suggestedBinding.questions, [
    {questionId:'practice-A',responseMode:'single_choice'}, {questionId:'essay-B',responseMode:'short_text'}
  ]);
  assert.doesNotMatch(renderCoursewarePair(spec).studentHtml, /practice-A|essay-B/);
  spec.stages[3].writingTasks[0].questionId = 'practice-A';
  assert.throws(() => buildCourseSpec(spec), /重复选择/);
  spec.stages[3].writingTasks[0].questionId = 'other';
  assert.throws(() => buildCourseSpec(spec), /候选题/);
  delete spec.candidateIds;
  assert.throws(() => buildCourseSpec(spec), /candidateIds/);
});

test('拒绝错误证据、失效跳转、时长冲突、空专题和混用模式', () => {
  for (const change of [
    s => s.stages[2].closeReading[0].evidenceSpan = 'unrelated',
    s => s.stages[2].closeReading[0].sentenceId = 'missing',
    s => s.reviews.day1.stageIds.push('missing'),
    s => s.stages[0].id = s.stages[1].id,
    s => s.classMinutes++,
    s => delete s.stages[0].wordFamilies,
    s => s.slides = [{}],
    s => s.passage = 'Extra',
  ]) {
    const spec = sample();
    change(spec);
    assert.throws(() => buildCourseSpec(spec), {code:'INVALID_ENGLISH_REVIEW'});
  }
});

test('170 分钟压力样例 · 106 行词表与 48 道客观题、两篇作文按 9 段排序', () => {
  const spec = sample();
  const [vocab, grammar, reading, writing] = spec.stages;
  spec.classMinutes = 170;
  delete spec.reviews;
  spec.candidateIds = [];
  spec.stages = [15,15,15,20,15,15,25,35,15].map((minutes,i) => {
    const part = structuredClone(i < 3 ? vocab : i === 6 ? reading : i === 7 ? writing : grammar);
    if (i < 3) part.wordFamilies = Array.from({length:[35,34,37][i]}, (_,n) => vocab.wordFamilies[n%3]);
    if (i === 7) {
      part.writingTasks.forEach((task,n) => {
        task.questionId = 'writing-' + n;
        spec.candidateIds.push(task.questionId);
      });
    } else {
      part.questions = Array.from({length:6}, (_,n) => {
        const questionId = 'q-' + i + '-' + n;
        spec.candidateIds.push(questionId);
        return {questionId, responseMode:'single_choice'};
      });
    }
    if (i === 6) part.closeReading[0].questionRef = part.questions[0].questionId;
    return { ...part, minutes, id:'s'+i };
  });
  const result = renderCoursewarePair(spec);
  const slides = slidesOf(result.studentHtml);
  assert.equal(slides.filter(s => s.type === 'word-cards').flatMap(s => s.words).length,106);
  assert.equal(slides.filter(s => s.id.endsWith('-practice')).length,9);
  assert.match(slides.find(s => s.id === 'unit-7-practice').html,/data-review-target="unit-7-close-reading"/);
  assert.deepEqual(result.suggestedBinding.questions.map(q => q.questionId),spec.candidateIds);
  assert.equal(result.suggestedBinding.questions.length,50);
  assert.deepEqual(result.suggestedBinding.questions.slice(42,44).map(q => q.responseMode),['short_text','short_text']);
  assert.ok(result.teacherSize < 3*1024*1024);
  spec.stages[6].closeReading[0].questionRef = 'wrong';
  assert.throws(() => renderCoursewarePair(spec), /关联题/);
});

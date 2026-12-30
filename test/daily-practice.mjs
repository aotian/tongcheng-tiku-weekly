import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { renderTeacherPage } from '../lib/teacher-page.js';
import { dailyPractice } from '../lib/daily-practice.js';
import { automatic, day, guardTitle, recommend, similar, summary } from '../lib/daily-selection.js';

const group = { id: 'g', schoolId: 'school', name: '数学示范班 · 三年级', subject: '数学' };
const student = { id: 's', full_name: '模拟学员' };
const service = {
  requireTeacher: async () => ({ userId: 'u', host: 'https://example.invalid', token: 'mock' }),
  assertClassUsable: async () => group,
  paperIntake: { listClassStudentsRemote: async () => [student] },
};
const input = {
  action: 'suggest',
  classId: 'g',
  studentId: 's',
  subject: '数学',
  count: 5,
  dueDate: new Date(Date.now() + 86400000).toISOString(),
};
const nodes = ['两步运算', '周长计算', '倍数关系', '小数乘法'].map((name, i) => ({ name, id: i + 1 }));
function mock(t) {
  const original = global.fetch;
  t.after(() => (global.fetch = original));
  const school = { school_id: 'school', owner_scope: 'school' };
  const questions = [];
  function q(id, k, content, correct_option, options, type) {
    questions.push({
      ...school,
      id,
      subject: '数学',
      grade: k === 4 ? '五年级' : '三年级',
      knowledge_id: k,
      content,
      correct_option,
      options,
      type: type || (options ? 'choice' : 'blank'),
    });
  }
  q('a', 1, '计算 48 ÷ (2 + 4)，结果是（　）。', 'B', ['6', '8', '12']);
  q('b', 2, '长方形的长是 8 厘米，宽是 5 厘米。它的周长是 ____ 厘米。', '26');
  q('c', 3, '书架上有 6 本故事书，科普书是它的 3 倍。科普书有多少本？', 'C', ['2 本', '9 本', '18 本']);
  q('d', 1, '果园里有 25 棵苹果树，梨树比苹果树少 9 棵。两种树共有 ____ 棵。', '41');
  q('e', 2, '用一根 36 厘米长的铁丝围成正方形，边长是（　）。', 'B', ['6 厘米', '9 厘米', '12 厘米']);
  q('f', 3, '小林跑了 400 米，小安跑了 100 米。小林跑的路程是小安的 ____ 倍。', '4');
  q('g', 1, '画图表示两步计算的过程。', null, null, 'open-ended');
  q('h', 1, '列式计算 28 + 5 × 6。', '58');
  q('i', 4, '求 2.5 与 3 的积。', '7.5');
  q('j', 1, '果园里有 35 棵苹果树，梨树比苹果树少 6 棵。两种树共有 ____ 棵。', '64');
  q('k', 1, '在空格内填数，18 + 9 − 3 = ____。', '24');
  q('l', 1, '一个数乘 4 再加 9，得到 33。这个数是 ____。', '6');
  q('m', 1, '按顺序计算 35 + 5 × 3。', '50');
  const h = {
    ...school,
    id: 'old',
    subject: '数学',
    class_id: 'g',
    assigned_to: ['s'],
    engine: 2,
    publish_type: 'targeted',
    created_by: 'u',
    status: 'published',
    title: '每日练习 1 · 两步运算、周长计算、倍数关系',
    created_at: new Date(Date.now() - 86400000).toISOString(),
  };
  const assignments = [
    h,
    { ...h, id: 'deleted', status: 'deleted' },
    { ...h, id: 'reset', status: 'closed', title: '复习' },
  ];
  const items = ['k', 'b0', 'c0', 'l', 'e0'].map((question_id, i) => ({
    question_id,
    id: 'x' + i,
    score: 1,
  }));
  q('b0', 2, '上次周长题', '1');
  q('e0', 2, '上次图形题', '1');
  q('c0', 3, '上次倍数题', '1');
  const m = { questions, assignments, writes: [], reveal: 'never', items, fail: false };
  function handler(url, init) {
    const u = new URL(url),
      path = u.pathname.split('/api/teacher/')[1];
    assert.equal(u.hostname, 'example.invalid');
    const body = init.body && JSON.parse(init.body);
    if (init.method !== 'GET') m.writes.push([init.method, path, body]);
    if (path === 'resources') {
      assert.equal(u.searchParams.get('scope'), 'school');
      const all = {
        questions,
        homework: assignments,
        papers: [{ ...school, id: 'p', title: '期末模拟卷', question_count: 1 }],
      }[u.searchParams.get('kind')];
      const page = +u.searchParams.get('page');
      return {
        items: all.slice((page - 1) * 10, page * 10),
        page,
        total: all.length,
        nodes,
        schoolId: 'school',
      };
    }
    if(path==='school-library')return {schools:[{id:'school',name:'示范校区'}]};
    if (path === 'exam-preview') return { links: [{ problem_id: 'h' }] };
    if (path === 'homework-v2/old/roster')
      return { students: [{ student_id: 's', current_attempt_id: 'att', submission_status: 'graded' }] };
    if (path === 'homework-v2/reset/roster')
      return { students: [{ student_id: 's', current_attempt_id: null }] };
    if (path === 'homework-v2/attempts/att')
      return {
        attempt: { id: 'att', student_id: 's', homework_id: 'old', status: 'graded' },
        items,
        results: items.map((it, i) => ({ item_id: it.id, score: i === 0 ? 0 : 1, max_score: 1 })),
      };
    if (path === 'homework-v2' && init.method === 'GET')
      return { enabled: true, answer_reveal_enabled: true, can_create: true };
    if (path === 'homework-v2' && init.method === 'POST') {
      m.draft = { ...h, ...body.homework, id: 'new', created_at: new Date().toISOString() };
      assignments.push(m.draft);
      m.saved = body.items.map((i, k) => ({ ...i, id: 'item' + k }));
      return { homework_id: 'new' };
    }
    if (path === 'homework-v2/new/answers') {
      if (body && !m.noReveal) m.reveal = body.answer_reveal;
      return { answer_reveal: m.reveal };
    }
    if (path === 'homework-v2/new/roster') return { students: [{ student_id: 's' }] };
    if (path === 'homework-v2/new') {
      if (init.method === 'PATCH') {
        assert.equal(m.reveal, 'on_submit');
        if (m.fail) throw Error('发布中断');
        Object.assign(m.draft, body.homework);
      }
      return { homework: m.draft, items: m.saved };
    }
    throw Error('意外调用 ' + path);
  }
  global.fetch = async (...args) => Response.json(handler(...args));
  return m;
}
const run = (args) => dailyPractice(service, { ...input, ...args }, true);
const confirm = (p) => run({ action: 'publish', previewId: p.previewId, confirm: true });
test('本校选题、试卷排除、跨年级、换题及手选解答题', async (t) => {
  const m = mock(t),
    p = await run({});
  assert.equal(p.selected.length, 3);
  assert.ok(p.selected.every((t) => t.grade === '三年级'));
  assert.equal(p.selected[0].wrong, 1);
  assert.equal(p.title, '每日练习 2 · 两步运算等 3 个知识点');
  assert.ok(p.picks.every((q) => q.auto && !['h', 'k', 'l'].includes(q.id)));
  const a = await run({ topics: ['1'], count: 2, includePaper: true });
  assert.ok(a.alternatives.flat().some((q) => q.id === 'h'));
  const b = await run({ topics: ['1'], count: 2, includePaper: true, exclude: ['期末模拟卷'] });
  assert.ok(!b.alternatives.flat().some((q) => q.id === 'h'));
  assert.equal((await run({ count: 1, topics: ['1'], picks: ['g'] })).picks[0].auto, false);
  assert.equal((await run({ topics: ['4'], count: 1 })).picks[0].id, 'i');
  assert.equal((await run({ topics: ['4'], count: 3 })).gaps[0].missing, 2);
  await assert.rejects(run({ topics: ['1'], count: 2, picks: ['d', 'j'] }), /相似/);
  await assert.rejects(run({ topics: ['1', '2', '3', '4'] }), /1–3/);
  await assert.rejects(run({ studentId: 'other' }), /在班/);
  assert.equal(m.writes.length, 0);
  m.questions[0].school_id = 'other';
  await assert.rejects(run({}), /归属/);
});
test('相近情境、连续全对两次轮换、未评分不算错、打卡拦截', () => {
  assert.ok(
    similar(
      { id: 'a', stem: '亮亮买了 2 本书和 3 枝笔，一共有多少件文具？' },
      { id: 'b', stem: '亮亮买了 4 本书和 6 枝笔，一共有多少件文具？' },
    ),
  );
  const record = (right) => ({ items: [{ topic: '1', right }] });
  const bank = [
    { id: 'x', topic: '1', auto: true },
    { id: 'y', topic: '2', auto: true },
  ];
  assert.equal(
    recommend(bank, [record(false), record(true), record(true)], { count: 1 }).selected[0].id,
    '2',
  );
  assert.equal(
    recommend(bank, [record(true), record(false), record(null)], { count: 1 }).selected[0].streak,
    0,
  );
  assert.match(summary({ title: '练习', items: [{ right: null }] }), /1 题待批改/);
  for (const word of ['打卡', '第 2 天', 'check-in', 'Day 12']) assert.throws(() => guardTitle(word), /打卡/);
  assert.equal(automatic({ type: 'blank' }), false);
  assert.equal(day('2026-01-01T16:00Z'), '2026-01-02');
});
test('仅面板确认，发布失败复用草稿，提交后公布先回读，成功后不可重复', async (t) => {
  const m = mock(t);
  const p = await run({ action: 'preview' });
  assert.equal(m.writes.length, 0);
  await assert.rejects(
    dailyPractice(service, { action: 'publish', previewId: p.previewId, confirm: true }),
    /面板/,
  );
  m.noReveal = true;
  await assert.rejects(confirm(p), /编号 new.*提交后公布/);
  assert.equal(m.writes.length, 2);
  m.noReveal = false;
  m.fail = true;
  await assert.rejects(confirm(await run({ action: 'preview' })), /编号 new.*发布中断/);
  assert.equal(m.draft.status, 'draft');
  const { resume } = await run({});
  assert.deepEqual(
    resume.picks,
    m.saved.map((x) => x.question_id),
  );
  m.fail = false;
  const again = await run({ action: 'preview' });
  assert.equal((await confirm(again)).receivers, 1);
  assert.deepEqual(m.draft.assigned_to, ['s']);
  assert.equal(m.draft.status, 'published');
  assert.equal(m.writes.filter((w) => w[0] === 'POST').length, 1);
  await assert.rejects(confirm(again), /面板/);
  await assert.rejects(run({ action: 'preview' }), /今天已经/);
});
test('预览后内容漂移拒绝发布，小结只采用有效评分', async (t) => {
  const m = mock(t);
  const p = await run({ action: 'preview' });
  assert.equal(p.reports.length, 1);
  assert.match(p.reports[0].summary, /5 道对了 4 道/);
  assert.doesNotMatch(p.reports[0].summary, /忘记|清楚/);
  m.questions[0].content = '新题干';
  await assert.rejects(confirm(p), /变化/);
  assert.equal(m.writes.length, 0);
});

if (process.env.DAILY_PANEL_OUTPUT)
  test('Chrome 单生面板切换、同知识点换题、预览和小结', async (t) => {
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME || 'playwright');
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 940, height: 2300 }, deviceScaleFactor: 2 });
    const m = mock(t),
      out = process.env.DAILY_PANEL_OUTPUT;
    mkdirSync(out, { recursive: true });
    const addReport = localReports(t);
    m.assignments[0].status = 'deleted';
    Object.assign(m.assignments[2], { status: 'published', title: '每日练习 1 · 周长计算' });
    const fixtureReport = () =>
      addReport({
        questions: [
          { number: '1', verdict: '错', topic: '两步运算' },
          { number: '2', verdict: '错', topic: '两步运算' },
        ],
      });
    m.questions[0].content = '一个角是 $90^\\circ$，另一个是 $120°$，前者是后者的几分之几？';
    m.questions[0].options = ['$\\frac{1}{2}$', '$\\frac{3}{4}$', '$\\frac{4}{3}$'];
    m.questions.find((q) => q.id === 'i').type = 'open-ended';
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== 'https://fixture.invalid') return route.abort();
      if (url.pathname === '/')
        return route.fulfill({ contentType: 'text/html', body: renderTeacherPage({ panelKey: 'mock' }) });
      const path = url.pathname.split('/api/')[1];
      if (path === 'daily') {
        try {
          assert.equal(req.headers()['x-tiku-panel-key'], 'mock');
          return await route.fulfill({ json: await dailyPractice(service, req.postDataJSON(), true) });
        } catch (e) {
          errors.push(e.message);
          return route.fulfill({ status: 400, json: { message: e.message } });
        }
      }
      const data = {
        status: { loggedIn: true, isTeacher: true, session: { fullName: '演示教师', role: 'teacher' } },
        classes: { classes: [group] },
        'my-courses': { courses: [] },
        'class-students': { students: [student] },
      };
      return route.fulfill({
        json: data[path] || { rows: [], courses: [], plans: [], lessons: [], cards: [], tasks: [] },
      });
    });
    await page.goto('https://fixture.invalid/');
    page.setDefaultTimeout(5000);
    await page.click('#dailyOpen');
    await page.selectOption('#selClass', 'g');
    await page.waitForFunction(() => document.querySelector('#dpSubject').value === '数学');
    await page.click('#dpSettings');
    await page.fill('#dpSubject', '英语');
    assert.equal(await page.inputValue('#dpSubject'), '英语');
    await page.fill('#dpSubject', '数学');
    await page.selectOption('#dpStudent', 's');
    await page.click('#dpSuggest');
    const dialog = page.locator('#daily');
    const snap = async (name) => {
      assert.ok(
        await dialog.evaluate(
          (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
        ),
      );
      await dialog.screenshot({ path: out + '/' + name + '.png' });
      if (process.env.WORKBENCH_OUT) {
        for (const [width, label] of [
          [1280, '宽屏'],
          [480, '分屏'],
        ]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: process.env.WORKBENCH_OUT + '/' + label + '-' + name + '.png',
            fullPage: true,
            scale: 'css',
          });
        }
        await page.setViewportSize({ width: 940, height: 2300 });
      }
    };
    await page.waitForSelector('.dpReview');
    await dialog.getByText('暂无错题记录，以下按可选题数量推荐').waitFor();
    await dialog.getByText('练习 1 还没提交').waitFor();
    await snap('暂无错题');
    const oldTime = m.assignments[2].created_at;
    m.assignments[2].created_at=new Date().toISOString();
    await dialog.getByText('上一步，选学生').click();
    await page.dispatchEvent('#dpCount','input');
    await page.click('#dpSuggest');
    await dialog.getByText('只读核对',{exact:true}).click();
    await dialog.getByText(/这里只能查看选题/).waitFor();
    assert.equal(await dialog.getByText('确认布置给这 1 名学生').count(),0);
    assert.equal(await page.inputValue('#dpPoints'),'5');
    assert.equal(await page.isEditable('#dpPoints'),false);
    await dialog.getByText('返回换题').click();
    m.assignments[2].created_at=oldTime;
    fixtureReport();
    addReport({ questions: [{ number: '3', verdict: '错', topic: '未配置' }] });
    const originalBatch = {
      id: 'only',
      classId: 'g',
      title: '检测卷',
      executionStatus: 'done',
      execution: { status: 'done' },
      commitOnly: true,
      questions: [{ reuseQuestionId: 'h' }],
    };
    Object.assign(service.paperIntake.store, { list: () => [originalBatch], load: () => originalBatch });
    m.assignments[0].status = 'published';
    m.assignments[2].status = 'closed';
    await dialog.getByText('上一步，选学生').click();
    assert.equal(await page.inputValue('#dpStudent'), 's');
    await page.click('#dpSuggest');
    await dialog.getByText('暂无错题记录，以下按可选题数量推荐').waitFor();
    await dialog.getByText('上一步，选学生').click();
    if (!(await page.isVisible('#dpSubject'))) await page.click('#dpSettings');
    await page.fill('#dpSubject', '数学');
    await page.click('#dpSuggest');
    await dialog.getByText('12 月试卷 错 2 题').waitFor();
    await dialog.getByText('有 1 题没对上，点开查看').waitFor();
    await dialog.getByText(/不用哪些卷子的题.*已排除 1 份原卷，1 题/).waitFor();
    assert.doesNotMatch(await dialog.innerText(), /连续全对 0 次/);
    assert.equal(await dialog.locator('details[open]').count(), 0);
    await dialog.locator('summary').filter({ hasText: '可选 0 题' }).waitFor();
    const formula = await dialog.locator('math').allTextContents();
    assert.ok(formula.includes('90°') && formula.includes('120°'), JSON.stringify(formula));
    const boxes = await dialog
      .locator('.dpOption mfrac')
      .evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length, 3);
    assert.ok(boxes[1].top > boxes[0].bottom + 6 && boxes[2].top > boxes[1].bottom + 6);
    await snap('选题建议');
    await page.locator('.swap').first().click();
    await page.locator('.choice button').last().click();
    await page.locator('.dpReview').click();
    await dialog.getByText('确认布置给这 1 名学生').waitFor();
    await snap('预览确认');
    await dialog.getByText('练习反馈', { exact: true }).click();
    await page.waitForSelector('#daily .copy');
    await snap('练习反馈');
    assert.equal(await dialog.getByText('复制文字',{exact:true}).isDisabled(),true);
    assert.equal(await dialog.locator('.dpEditor img').count(),0);
    await dialog.getByText('确认文字',{exact:true}).click();
    await page.waitForSelector('#daily button:enabled:text("复制文字")');
    await page.fill('#daily .copy','重新编辑');
    assert.ok(await dialog.getByText('复制文字',{exact:true}).isDisabled());
    await dialog.getByText('一页图',{exact:true}).click();
    await dialog.locator('.dpPair').first().waitFor();
    assert.match(await dialog.innerText(),/手动填写/);
    const field=dialog.locator('.dpEditor textarea').first();
    await field.fill('粗心');
    assert.match(await dialog.innerText(),/请核实/);
    await field.fill('排球过网');
    await dialog.getByText('更新预览',{exact:true}).click();
    await dialog.getByText(/请修改标出的内容/).waitFor();
    assert.equal(await field.inputValue(),'排球过网');
    assert.deepEqual(errors, []);
    assert.equal(m.writes.length, 0);
  });

test('重置不计错，删除不计次，按评分记录满分判定，未提交只预留', async (t) => {
  const m = mock(t);
  m.items[1].score = 3;
  m.assignments[2].homework_items = [{ question_id: 'a' }];
  m.assignments[2].status = 'published';
  m.assignments[2].due_date = input.dueDate;
  const p = await run({});
  assert.ok(!p.picks.some((q) => q?.id === 'a'));
  assert.equal(p.selected[0].wrong, 1);
  assert.match(p.reports[0].summary, /5 道对了 4 道/);
  m.assignments[2].status = 'closed';
  assert.equal((await run({})).picks[0].id, 'a');
  m.assignments[0].status = 'deleted';
  const clean = await run({});
  assert.match(clean.title, /每日练习 1 ·/);
  assert.ok(clean.topics.every((t) => t.wrong === 0));
  assert.deepEqual(clean.reports, []);
});

test('仅读本班已完成的仅入库原卷，包含复用题，忽略其他班级', async () => {
  const { localPapers } = await import('../lib/local-paper-index.js');
  const store = {
    list: () => ['a', 'b'].map((classId) => ({ classId, id: classId, executionStatus: 'done' })),
    load: (user, id) => {
      assert.equal(user, 'teacher');
      assert.equal(id, 'a');
      return {
        classId: id,
        commitOnly: true,
        execution: { status: 'done', questionIdMap: { p: '1' } },
        questions: [{ id: 'p' }, { id: 'q', reuseQuestionId: '2' }],
      };
    },
  };
  assert.deepEqual(
    localPapers(store, 'teacher', 'a')[0].questions.map((q) => q.id),
    ['1', '2'],
  );
  assert.ok(renderTeacherPage({}).includes('function panelFormula('));
});

test('草稿题不能推荐、换入、恢复', async (t) => {
  const m = mock(t);
  const p = await run({ action: 'preview' });
  m.fail = true;
  await assert.rejects(confirm(p), /发布中断/);
  const id = p.picks[0].id;
  m.questions.find((q) => q.id === id).question_payload = { content_status: 'draft' };
  const r = await run({});
  assert.equal(r.resume, undefined);
  assert.ok(![...r.picks, ...r.alternatives.flat()].some((q) => q?.id === id));
  await assert.rejects(run({ topics: [p.picks[0].topic], count: 1, picks: [id] }), /不可选/);
});
test('24题检测卷排除、30题变式练习可用，按批切换，未分类待确认', async (t) => {
  const m = mock(t);
  assert.match((await run({})).warning, /无法识别试卷原题/);
  m.questions.length = 0;
  const drafts = ['24 题检测卷', '30 题变式练习', '材料'].map((title, i) => {
    const questions = Array.from({ length: [24, 30, 1][i] }, (_, j) => {
      const id = i + '-' + j;
      m.questions.push({
        id,
        school_id: 'school',
        owner_scope: 'school',
        grade: '三年级',
        subject: '数学',
        knowledge_id: 1,
        content: title + j,
        type: 'blank',
        correct_answer: '5',
        question_payload: { originalNo: j + 1, source: { title } },
      });
      return { id, originalNo: j + 1, reuseQuestionId: id };
    });
    return {
      id: 'batch' + i,
      title,
      questions,
      classId: 'g',
      executionStatus: 'done',
      commitOnly: true,
      execution: { status: 'done' },
    };
  });
  service.paperIntake.store = { list: () => drafts, load: (u, id) => drafts.find((d) => d.id === id) };
  t.after(() => delete service.paperIntake.store);
  const p = await run({ count: 1 });
  assert.deepEqual(
    p.batches.map((b) => [b.count, b.exclude]),
    [
      [24, true],
      [30, false],
      [1, null],
    ],
  );
  assert.equal(p.topics[0].available, 30);
  assert.ok([...p.picks, ...p.alternatives.flat()].every((q) => q.id.startsWith('1-')));
  await assert.rejects(run({ count: 1, action: 'preview' }), /未分类/);
  assert.equal(
    (await run({ count: 1, batchChoices: { batch0: false, batch1: true, batch2: true } })).topics[0]
      .available,
    24,
  );
});
test('保留不等式，解析题干、选项和备选题配图', async (t) => {
  const m = mock(t);
  const url = 'https://example.invalid/q.png';
  Object.assign(m.questions[0], {
    content: '<p>$-3<x<0$ 或 $x>2$</p>',
    images: [url],
    options: [{ text: 'A', imageUrl: url }, 'B'],
  });
  const p = await run({ topics: ['1'], count: 1, picks: ['d'] });
  const q = p.alternatives[0].find((q) => q.id === 'a');
  assert.equal(q.stem, '$-3<x<0$ 或 $x>2$');
  assert.deepEqual(q.images, [url]);
  assert.deepEqual(q.optionImages[0], [url]);
  assert.match(renderTeacherPage({ panelKey: 'test' }), /配图加载失败/);
});
test('跨年级只自动推荐错过的知识点', async (t) => {
  mock(t);
  const bank = [{ id: 'a', grade: '五年级', topic: 'x', auto: true, stem: '计算', paper: '' }];
  assert.equal(recommend(bank, [], { grade: '三年级' }).selected.length, 0);
  assert.equal(
    recommend(bank, [{ items: [{ id: 'old', topic: 'x', right: false }] }], { grade: '三年级' }).selected[0]
      .id,
    'x',
  );
});

import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
function localReports(t) {
  const dir = mkdtempSync(join(tmpdir(), 'daily-reports-'));
  mkdirSync(join(dir, 'mistakes'));
  service.paperIntake.store = { userDir: () => dir };
  t.after(() => {
    delete service.paperIntake.store;
    rmSync(dir, { recursive: true, force: true });
  });
  return (overrides = {}) => {
    const id = randomUUID(),
      path = join(dir, 'mistakes', id + '.json');
    const value = JSON.stringify({
      approvedAt: new Date().toISOString(),
      title: '12 月试卷',
      subject: 'math',
      studentId: 's',
      classId: 'g',
      questions: ['周长计算', '周长计算', '未收录主题']
        .map((topic, i) => ({ number: String(i + 1), topic, verdict: '错' }))
        .concat([{ topic: '两步运算', verdict: '对' }]),
      ...overrides,
    });
    writeFileSync(path, value);
    return { id, path, value };
  };
}
test('只统计当前学生已审核报告，知识点精确对应，未知项单列', async (t) => {
  mock(t);
  const add = localReports(t);
  add();
  add({ approvedAt: null });
  add({ studentId: 'other' });
  add({ classId: 'other' });
  add({ subject: 'english' });
  const p = await run({});
  assert.equal(p.selected[0].name, '周长计算');
  assert.equal(p.selected[0].wrong, 2);
  assert.deepEqual(p.selected[0].sources, ['12 月试卷 错 2 题']);
  assert.equal(p.topics.find((x) => x.id === '1').wrong, 1);
  assert.equal(p.unmatched.length, 1);
});
test('未绑定报告仅由面板明确关联一次，报告文件不变', async (t) => {
  mock(t);
  const { id, path, value } = localReports(t)({ studentId: null, classId: null });
  assert.equal((await run({})).unbound.length, 1);
  const req = { ...input, action: 'linkReport', reportId: id, confirm: true };
  await assert.rejects(dailyPractice(service, req), /教师面板/);
  await assert.rejects(run({ ...req, confirm: false }), /核实/);
  await assert.rejects(run({ ...req, studentId: 'other' }), /在班/);
  await run(req);
  await assert.rejects(run(req), /核实/);
  const p = await run({});
  assert.equal(p.unbound.length, 0);
  assert.equal(p.selected[0].wrong, 2);
  assert.equal(readFileSync(path, 'utf8'), value);
});
test('无历史按可选数量排序，未交练习提示不阻止预览', async (t) => {
  const m = mock(t);
  m.assignments[0].status = 'deleted';
  Object.assign(m.assignments[2], { title: '每日练习 1 · 周长计算', status: 'published' });
  const p = await run({ action: 'preview' });
  assert.equal(p.emptyHistory, true);
  assert.deepEqual(p.outstanding, ['练习 1 还没提交']);
  assert.ok(p.previewId);
  assert.ok(p.topics[0].available >= p.topics[1].available);
});
test('班级学科优先，缺省仅使用当前班的唯一题库学科，不能猜', async (t) => {
  const m = mock(t);
  const ask = () => run({ action: 'subjects', studentId: '' });
  assert.equal((await ask()).subject, '数学');
  t.mock.method(service, 'assertClassUsable', async () => ({ ...group, subject: null, name: '示范班' }));
  assert.equal((await ask()).subject, '');
  m.questions[0].class_id = 'g';
  assert.equal((await ask()).subject, '数学');
  Object.assign(m.questions[1], { class_id: 'g', subject: '英语' });
  assert.equal((await ask()).subject, '');
});
test('补全考试关键词，练习优先，删除批次和重复编号不计', async (t) => {
  const m = mock(t);
  const drafts = [
    '检查',
    '月考',
    '测试',
    '测验',
    '调研',
    '模拟',
    '真题',
    '测试练习',
    '月考变式',
    '模拟举一反三',
    '已删除',
  ].map((title, i) => ({
    id: 'b' + i,
    classId: 'g',
    title,
    executionStatus: 'done',
    commitOnly: true,
    execution: { status: 'done' },
    questions: [
      { reuseQuestionId: 'gone' },
      { reuseQuestionId: i === 10 ? 'gone' : 'a' },
      { reuseQuestionId: i === 10 ? 'gone' : 'a' },
    ],
  }));
  m.questions.push({ ...m.questions[0], id: 'gone', deleted_at: '2021' });
  service.paperIntake.store = { list: () => drafts, load: (u, id) => drafts.find((d) => d.id === id) };
  t.after(() => delete service.paperIntake.store);
  const p = await run({});
  assert.equal(p.batches.length, 10);
  assert.equal(
    p.batches.reduce((n, b) => n + b.uniqueCount, 0),
    1,
  );
  assert.ok(p.batches.every((x, i) => x.count === 1 && x.exclude === i < 7));
});
test('编码不作名称，重名和笼统知识点带章节，重名报告不猜', async (t) => {
  const m = mock(t);
  const add = localReports(t);
  add({ questions: [{ number: '1', verdict: '错', topic: '应用' }] });
  const old = structuredClone(nodes);
  t.after(() => nodes.splice(0, nodes.length, ...old));
  for (const node of nodes.slice(0, 2)) {
    node.name = '应用';
    node.parent_id = 10 + node.id;
  }
  nodes.push({ id: 11, name: '第1章 比例' }, { id: 12, name: '第2章 函数' });
  for (const q of m.questions.filter((q) => q.knowledge_id === 3)) {
    q.knowledge_id = 999;
    q.knowledge_points = ['m9a.29.app'];
  }
  const p = await run({});
  assert.equal(p.topics.at(-1).name, '未命名知识点');
  assert.ok(p.topics.some((t) => t.name === '第1章 比例 · 应用'));
  assert.equal(p.unmatched[0].reason, '同名，请核对章节');
  assert.ok(!JSON.stringify(p).includes('m9a.29.app'));
});
test('标题两个点完整，三个点缩短', async (t) => {
  mock(t);
  assert.equal((await run({ topics: ['1', '2'] })).title, '每日练习 2 · 两步运算、周长计算');
  assert.equal((await run({ topics: ['1', '2', '3'] })).title, '每日练习 2 · 两步运算等 3 个知识点');
});

test('缺目录按本校 ID 只读补全，旧报告按名称、新报告按编号，不跨编号猜测', async (t) => {
  const m = mock(t),
    add = localReports(t);
  m.assignments.length = 0;
  for (const q of m.questions)
    if (q.knowledge_id === 3) {
      q.knowledge_id = 81;
      q.knowledge_points = ['book.graph'];
    }
  const original = global.fetch;
  let calls = 0;
  global.fetch = async (url, opt) => {
    const u = new URL(url);
    if (!u.pathname.endsWith('/knowledge_tree')) return original(url, opt);
    calls++;
    assert.equal(opt.method, 'GET');
    assert.equal(u.searchParams.get('id'), 'in.(81)');
    return Response.json([{ id: 81, name: '图像与性质', path: ['数学', '反比例函数', '图像与性质'] }]);
  };
  const file = add({
    questions: [
      ...Array.from({ length: 4 }, (_, i) => ({ number: String(i + 1), verdict: '错', topic: '图像与性质' })),
      { number: '5', verdict: '错', knowledgeId: 2, topic: '旧称' },
      { number: '6', verdict: '错', knowledgeId: 88, topic: '周长计算' },
    ],
  });
  const p = await run({});
  assert.equal(calls, 1);
  assert.equal(p.topics[0].name, '反比例函数 · 图像与性质');
  assert.equal(p.topics[0].wrong, 4);
  assert.equal(p.topics.find((x) => x.id === '2').wrong, 1);
  assert.deepEqual(
    p.unmatched.map((q) => q.number),
    ['6'],
  );
  assert.equal(readFileSync(file.path, 'utf8'), file.value);
});
test('目录缺失时同组第一题第二项的中文优先于最后一题编码', async (t) => {
  const m = mock(t),
    add = localReports(t);
  m.questions
    .filter((q) => q.knowledge_id === 3)
    .forEach((q, i) => {
      q.knowledge_id = 82;
      q.knowledge_points = i ? ['x.code'] : ['x.code', '倍数应用'];
    });
  add({ questions: [{ number: '1', verdict: '错', topic: '倍数应用' }] });
  const p = await run({});
  assert.equal(p.unmatched.length, 0);
  assert.equal(p.topics.find((x) => x.id === '82').name, '倍数应用');
});
test('错数相同先选题多的，缺题由其他错点补足，重播和同点换题一致', () => {
  const bank = ['甲', '乙', '丙', '丁'].map((stem, i) => ({
    id: stem,
    stem,
    topic: i ? 'a' : 'b',
    name: i ? '甲组' : '乙组',
    auto: true,
  }));
  const records = [{ items: ['a', 'b'].map((topic) => ({ topic, right: false })) }];
  const p = recommend(bank, records, { count: 4 });
  assert.deepEqual(
    p.selected.map((t) => t.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    p.slots.map((t) => t.id),
    ['a', 'b', 'a', 'a'],
  );
  assert.equal(p.gaps.length, 0);
  assert.match(p.substitutions[0], /乙组.*甲组/);
  assert.deepEqual(
    recommend(bank, records, { topics: ['a', 'b'], count: 4, picks: p.picks.map((x) => x.id) }).picks,
    p.picks,
  );
});

import {simpleTopic,difficulty} from '../lib/daily-selection.js';
test('难度偏好、缺口、手选上限和升序',()=>{
 const bank=['甲','乙','丙','丁','戊'].map((id,i)=>({id,stem:id,auto:true,topic:'t',difficulty:difficulty([3,5,1,4,null][i])}));
 const choose=input=>recommend(bank,[],{count:1,...input});
 assert.equal(choose({}).picks[0].difficulty,'中等');
 assert.equal(choose({difficulty:'基础'}).picks[0].difficulty,'基础');
 const p=choose({difficulty:'不限',count:4});
 assert.deepEqual(p.picks.map(q=>q?.difficulty),['基础','中等','未标难度',undefined]);
 assert.equal(p.gaps[0].missing,1);
 assert.throws(()=>choose({count:2,picks:['乙','丁']}),/最多/);
 assert.deepEqual(choose({count:2,picks:['乙','甲']}).picks.map(q=>q.id),['甲','乙']);
});
test('核对后改分改标题再次检查，内部标记不外发',async t=>{
 const m=mock(t);
 assert.equal(simpleTopic('第6章 反比例函数（待核对） · 图像与性质'),'反比例函数');
 assert.equal(simpleTopic('第1章 相似三角形 · 相似三角形的性质'),'相似三角形的性质');
 const preview=opts=>run({action:'preview',...opts});
 assert.equal((await preview({})).points,5);
 await assert.rejects(preview({titleSuffix:'第1天打卡'}),/打卡/);
 await assert.rejects(preview({points:-1}),/分值/);
 const p=await preview({points:7,titleSuffix:'反比例函数（待核对）'});
 assert.equal(p.title,'每日练习 2 · 反比例函数');
 await confirm(p);assert.ok(m.saved.every(i=>i.score===7));
});

import {feedbackSummary, refineNotes, feedback, feedbackItem, checkCopy, draftFeedback, pageFeedback} from '../lib/daily-feedback.js';
function exercise(states=[true,true,true,false,true],events=[]){
  const items=states.map((right,i)=>({id:'item'+i,detail:feedbackItem(
    {answers:{item:{q:right?'D':'A'}}},
    {id:'item',question:{content:'模拟学员 求顶点',correct_option:'D',analysis:'用配方法'}},
    {topic:'t',name:'二次函数的简单应用（待核对）'},
    {right,score:right?5:0,max:5},i+1,['模拟学员'])}));
  return feedback({id:'h',attemptId:'att',time:'2026-12-01',items},events);
}
const sampleDraft={shortNames:['排球过网','货车过拱门','设计喷泉','喷头下降多少','靠墙围菜地'],contrast:'先代入横坐标，再比较高度。',methods:Array(5).fill('配方找出顶点'),idea:'将函数写为 $y=(x-2)^2+1$，读出顶点。',example:'求二次函数的顶点坐标。',observation:'排球、拱门、喷泉、菜地都做对了，抛物线整体下移还要再练。',next:'练习把二次函数化成顶点式。'};
test('默认文字按实际评分；无同类题留空，关联只用此前同一知识点的错题',()=>{
  const r=exercise();
  assert.deepEqual([r.correct,r.score,r.total,r.number,r.rows[3].original,r.rows[3].answer],[4,20,25,'4','A','D']);
  assert.equal(r.summary,'今天练的是二次函数的简单应用，5 道对了 4 道。第 4 题需要再练。');
  assert.doesNotMatch(JSON.stringify(r),/模拟学员|待核对|已掌握|进步/);
  assert.deepEqual(r.rows[0].related,[]);
  const related=exercise([true],[{time:'2026-11-01',items:[{topic:'t',number:'22(3)'},{topic:'other',number:'5'}]},{time:'2026-12-02',items:[{topic:'t',number:'6'}]}]);
  assert.deepEqual(related.rows[0].related,[]);assert.ok(related.rows[0].sameTopic);
  assert.deepEqual(related.progress,['1']);
  assert.match(related.summary,/这次全对/);
});
test('文字和图片只开放给面板；确认及版本校验；待批改禁用',async t=>{
 const m=mock(t);
 const {reports:[r]}=await run({action:'summary'});
 assert.equal(r.correct,4);
 const request={action:'feedbackText',homeworkId:r.id,revision:r.revision,text:r.summary};
 await assert.rejects(run(request),/确认/);
 await assert.rejects(dailyPractice(service,{...input,...request,confirm:true}),/面板/);
 assert.equal((await run({...request,confirm:true})).text,r.summary);
 await assert.rejects(run({...request,confirm:true,revision:'old'}),/变化/);
 await assert.rejects(pageFeedback({}, {...request,action:'feedbackExport'},r),/确认/);
 const pending=exercise([true,null]);
 assert.match(pending.summary,/待批改/);
 await assert.rejects(pageFeedback({},{action:'feedbackExport',confirm:true,revision:pending.revision},pending),/待批改/);
 assert.equal(m.writes.length,0);
});
test('只向模型提供脱敏题目、解析与作答；禁止猜测、个人信息及无依据掌握',async()=>{
 const r=exercise();
 await assert.rejects(draftFeedback(()=>null,r),/隐私/);
 const safe=exercise();
 for(const q of safe.rows){q.stem='学校要靠一面墙';q.hidden=false}
 const adapter={prepareCall:async({provider,model})=>{assert.equal(model,'selected');assert.equal(provider,'local');return {async *stream({system,messages}){
  assert.match(system,/不猜错因/);
  const s=messages[0].content[0].text;
  assert.match(s,/用配方法/);assert.match(s,/学校要靠一面墙/);assert.doesNotMatch(s,/模拟学员|attemptId|studentId|示范学校/);
  yield {type:'text-delta',text:JSON.stringify(sampleDraft)};
 }}}};
 assert.deepEqual(await draftFeedback(()=>adapter,safe,{provider:'local',model:'selected'}),sampleDraft);
 for(const s of ['模拟学员','账号123','xx@example.com','实验中学','测试校区','13800138000'])assert.throws(()=>checkCopy(s,['模拟学员','账号123','实验中学','测试校区']));
 for(const s of ['已掌握','这次粗心','学校要靠一面墙','实验学校','因为姓名和账号都有进步'])assert.equal(checkCopy(s),s);
});
test('一页图五道含公式、全对代表题、超长拒绝',async()=>{
 const render=(r,draft=sampleDraft)=>pageFeedback({},{action:'feedbackPreview',subject:'数学',revision:r.revision,draft},r);
 for(const r of [exercise(),exercise(Array(5).fill(true))]){
 const {inline,checkedSummary}=await render(r);assert.equal(checkedSummary,undefined);assert.match(inline,/^data:image\/png;base64,iVBOR/);
 assert.equal(Buffer.from(inline.split(',')[1],'base64').readUInt32BE(16),2160);
 }
 await assert.rejects(render(exercise(),{...sampleDraft,idea:'请精简'.repeat(300)}),/一页放不下/);
});
import {inspectDraft,fullAnswer} from '../lib/daily-feedback.js';
import {practiceMarkup} from '../lib/feedback-page.js';
test('不限可手动选多道难题，不自动补难题，其他两档仍限一题',()=>{
 const bank=['甲','乙','丙'].map((id,i)=>({id,stem:id,topic:'t',auto:true,difficulty:i?'难':'基础'}));
 const plan=(difficulty,picks)=>recommend(bank,[],{difficulty,count:3,topics:['t'],picks});
 for(const level of ['基础','中等','不限'])assert.equal(plan(level).gaps[0].missing,2);
 const picks=['甲','乙','丙'];
 for(const level of ['基础','中等'])assert.throws(()=>plan(level,picks),/最多/);
 assert.deepEqual(plan('不限',picks).picks.map(q=>q.id),picks);
 assert.ok(plan('不限',['甲','乙',null]).alternatives[2].some(q=>q.id==='丙'));
});
test('不替换题干，普通学校名和普通词不拦，只拦真实校区、账号、联系方式',()=>{
 for(const stem of ['学校要靠一面墙','实验学校','因为有进步，学校要求写姓名、账号']){
  const q=feedbackItem({},{question:{content:stem}},null,{},1,['示范学校']);
  assert.equal(q.stem,stem);assert.equal(q.hidden,false);
 }
 const problem={content:'实验学校'};
 assert.ok(feedbackItem({},{question:problem},null,{},1,['实验学校']).hidden);
 assert.equal(problem.content,'实验学校');
});
test('一对一关系才写题号，多个对应不猜，试卷同类只概括一次',()=>{
 const e={time:'2026-10-01',items:[{topic:'t',questionIds:['item0','item1'],number:'22(2)'},{topic:'t',questionIds:['item1'],number:'19'}]};
 const report=exercise(undefined,[e]);
 assert.deepEqual(report.rows.map(q=>q.related),[['22(2)'],[],[],[],[]]);
 assert.match(report.summary,/今天练的是二次函数的简单应用，5 道对了 4 道。第 4 题需要再练。$/);
 assert.doesNotMatch(report.summary,/未得满分/);
 const data={...report,title:'每日练习 1',grade:'九年级',subject:'数学',detail:'同类知识点在试卷中错过',rows:report.rows.map((q,i)=>({...q,shortName:sampleDraft.shortNames[i],method:sampleDraft.methods[i]})),chosen:'A. 第①步',expected:'D. 第④步'};
 const html=practiceMarkup({...data,preview:true},'',String,'');
 assert.equal(html.match(/<th>/g).length,4);
 assert.equal(html.match(/<td class="n">/g).length,5);
 const unlinked=practiceMarkup({...data,rows:data.rows.map(q=>({...q,related:[]}))},'',String,'');
 assert.equal(unlinked.match(/<th>/g).length,3);
 assert.doesNotMatch(unlinked,/对应试卷|<td class="n">|<table class="linked">/);
 assert.match(unlinked,/<th>题目<\/th><th>核心方法<\/th><th>情况<\/th>/);
 assert.equal(html.match(/同类知识点在试卷中错过/g).length,1);
 assert.doesNotMatch(html,/<th>知识点|<th>正确答案|<th>本次答案/);
 for(const text of ['本次完成','本次进步','预览 · 待老师确认','九年级','每日练习 1','排球过网','第①步','第④步'])assert.ok(html.includes(text));
 const final=practiceMarkup({...data,progress:false},'',String,'');
 assert.match(final,/本次重点/);assert.doesNotMatch(final,/预览 · 待老师确认/);
});
test('部分起草异常只标该项，短名十字，模型不可用仍可以手动填完导出',async()=>{
 const r=exercise();
 const partial=inspectDraft(r,{...sampleDraft,shortNames:['一二三四五六七八九十甲',...sampleDraft.shortNames.slice(1)]});
 assert.deepEqual(Object.keys(partial.issues),['shortNames0']);
 assert.equal(partial.draft.idea,sampleDraft.idea);
 const args={action:'feedbackDraft',subject:'数学',revision:r.revision};
 const blank=await pageFeedback({},args,r);
 assert.match(blank.notice,/手动/);
 assert.equal(blank.draft.methods.length,5);
 const out=await pageFeedback({},{...args,action:'feedbackExport',confirm:true,draft:sampleDraft},r);
 assert.match(out.checkedSummary,/考的是配方找出顶点。$/);
 assert.equal(Buffer.from(out.inline.split(',')[1],'base64').readUInt32BE(20),3184);
});
test('右侧展示原作答快照的选项内容，不拿现题库的其他版本代替',()=>{
 const q=feedbackItem({answers:{x:{q:'A'}}},{id:'x',question:{content:'学校要靠一面墙',correct_option:'D',options:['第①步','第②步','第③步','第④步']}},{options:['A. 旧版本']},{},4,[]);
 assert.equal(fullAnswer(q,q.original),'A. 第①步');
 assert.equal(fullAnswer(q,q.answer),'D. 第④步');
});
test('文字仅引用核对后的具体方法，不重复知识点或承诺下次安排',()=>{
 const report=exercise();
 const methods=sampleDraft.methods.slice();
 methods[3]='抛物线整体下移后高度怎么变';
 const text=feedbackSummary(report,{methods,next:'继续练习配方法'});
 assert.equal(text,'今天练的是二次函数的简单应用，5 道对了 4 道。第 4 题需要再练，考的是抛物线整体下移后高度怎么变。');
 methods[3]=report.rows[3].name;
 assert.equal(feedbackSummary(report,{methods}),report.summary);
});
test('学习观察按情境归纳，错在哪里只保留做法，已合规内容不改',()=>{
 const report=exercise();
 const method='第④步应比较池边的高度：下移前是 1.75 米，所以喷头要降 1.75 米。';
 const raw={...sampleDraft,observation:'5 道对了 4 道，第 4 题选 A，正确答案为 D。',contrast:'选 A、正确为 D，'+method};
 const notes=refineNotes(report,raw);
 assert.equal(notes.observation,'排球过网、货车过拱门、设计喷泉、靠墙围菜地都做对了，喷头下降多少还要再练。');
 assert.equal(notes.contrast,method);
 assert.deepEqual(inspectDraft(report,notes).issues,{});
 assert.deepEqual(refineNotes(report,sampleDraft),sampleDraft);
 assert.deepEqual(Object.keys(inspectDraft(report,raw).issues).sort(),['contrast','observation']);
});

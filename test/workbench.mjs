import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renderTeacherPage } from '../lib/teacher-page.js';

if (process.env.WEEKLY_PANEL_CHROME)
  test('工作台按实际待办显示，区分空、草稿和读取失败', async (t) => {
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [],
      writes = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let mode = 'normal';
    const report = {
      topicChoices: {},
      causeOptions: [],
      title: '十二月试卷 · 三角形与面积',
      reportId: 'demo',
      detail: '核对解题过程',
      teacherNote: '',
      pending: ['待确认'],
      crops: [{ number: '17' }],
      groups: [
        {
          number: '17',
          stem: '直角三角形的两条直角边分别为 6 和 8，求斜边长。',
          verdict: '错',
          original: '14',
          answer: '10',
          reasons: ['第17题：请核对手写数字'],
          steps: ['由勾股定理求斜边。'],
          first: { answer: '10', verification: '两条直角边的平方和为 100。' },
        },
      ],
    };
    await page.route('**/*', (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        key = url.pathname.split('/api/')[1];
      if (!key)
        return route.fulfill({ contentType: 'text/html', body: renderTeacherPage({ panelKey: 'mock' }) });
      if (req.method() !== 'GET' && !(key === 'homework/delete' && req.postDataJSON().confirm === false))
        writes.push(key);
      if (key === 'classes' && mode === 'badClasses') return route.fulfill({ status: 500, json: {} });
      if (key === 'mistakes/reviews' && mode === 'error') return route.fulfill({ status: 500, json: {} });
      const empty = mode === 'empty';
      const data = {
        status: { loggedIn: true, isTeacher: true, session: { role: 'teacher', fullName: '演示教师' } },
        classes: { classes: [{ id: 'g', name: '九年级数学 · 周六班', ownedByMe: true, subject: '数学' }] },
        'my-courses': { courses: [{ id: 'c', title: '数学复习' }] },
        'class-students': { students: [{ id: 's', full_name: '示例学员' }] },
        topics: { topics: [{ id: 12, name: '图形与面积' }] },
        plans: { plans: [{ id: 'plan', name: '本学期' }] },
        chapters: { chapters: [] },
        'homework-list': { rows: [{ id: 'd', engine: 2, title: '每日练习 3 · 相似三角形' }] },
        'homework/delete': {
          status: empty ? 'draft' : 'published',
          recipient_count: 1,
          submitted_count: 0,
          publish_type: 'targeted',
          class_name: '周六班',
        },
        'mistakes/reviews': empty ? [{ ...report, approvedAt: '2026-01-01' }] : [report],
        'paper/draft': {
          draft: null,
          drafts: [
            {
              title: '单元检测 · 圆与函数',
              questionCount: 24,
              id: 'x',
              executionStatus: empty ? 'done' : 'draft',
            },
          ],
        },
      };
      return route.fulfill({
        json: data[key] || { cards: [], plans: [], lessons: [], courses: [], tasks: [] },
      });
    });
    const reload = async () => {
      await page.goto('https://demo.invalid/');
      await page.locator('#todos').filter({ hasNotText: '正在读取' }).waitFor();
    };
    await reload();
    assert.equal(await page.locator('.wbRow').count(), 3);
    assert.equal(await page.locator('#desk .primary:visible').count(), 1);
    await page.focus('#rail [data-view=tools]');
    await page.keyboard.press('Enter');
    await page.locator('#tools').waitFor();
    for (const [name, width, scheme] of [
      ['宽屏', 1280, 'light'],
      ['分屏', 480, 'light'],
      ['深色', 480, 'dark'],
    ]) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      for (const [id, title] of Object.entries({
        today: '今天',
        daily: '每日练习',
        report: '错题报告',
        paper: '录入试卷',
        week: '本周课程',
        tools: '更多工具',
      })) {
        await page.click('#rail [data-view=' + id + ']');
        if (id === 'report') await page.waitForSelector('#reviewItems article');
        if (id === 'today') await page.waitForSelector('.wbRow');
        const snapshot = async (label) => {
          await page.evaluate(() => window.scrollTo(0, 0));
          assert.equal(
            await page.evaluate(
              () =>
                document.querySelector('#desk').scrollWidth <=
                document.querySelector('#desk').clientWidth + 1,
            ),
            true,
            name + label,
          );
          assert.ok(
            (await page
              .locator('#desk button.primary:visible,#daily button.active:visible:not(nav button)')
              .count()) <= 1,
            name + label,
          );
          assert.doesNotMatch(
            await page.innerText('#desk'),
            /topicId|UUID|\bentrance\b|\bmath\b|lesson_sidebar|OSS/,
          );
          if (process.env.WORKBENCH_OUT)
            await page.screenshot({
              path: process.env.WORKBENCH_OUT + '/' + name + '-' + label + '.png',
              fullPage: true,
            });
        };
        if (id === 'tools')
          assert.equal(
            await page
              .locator('#goHw')
              .evaluate(
                (b) =>
                  getComputedStyle(b).backgroundColor ===
                  getComputedStyle(b.closest('#tools').querySelector('#goCopy')).backgroundColor,
              ),
            false,
          );
        await snapshot(title);
        if (id === 'week') {
          for (const [p, label] of [
            ['p2', '双版课件'],
            ['p3', '任务安排'],
            ['p4', '发布预演'],
            ['p1', '建课排课'],
          ]) {
            await page.click('[data-pane=' + p + ']');
            await snapshot(label);
          }
        }
      }
    }
    await page.selectOption('#selClass', 'g');
    await page.click('#goCopy');
    assert.equal(await page.inputValue('#mode'), 'chain-copy');
    await page.selectOption('#selCourse', 'c');
    await page.selectOption('#mode', 'append-lesson');
    await page.selectOption('#lessonTopicIdChoice', '12');
    assert.equal(await page.inputValue('#lessonTopicId'), '12');
    await page.click('[data-pane=p3]');
    await page.selectOption('#hwPublishType', 'targeted');
    await page.check('.names input');
    assert.equal(await page.inputValue('#hwAssigned'), 's');
    await page.selectOption('#taskType', 'exam');
    assert.equal(await page.inputValue('#taskRef'), '');
    mode = 'empty';
    await reload();
    assert.match(await page.innerText('#todos'), /今天没有要处理的事/);
    mode = 'error';
    await reload();
    assert.match(await page.innerText('#todos'), /报告读取失败/);
    assert.doesNotMatch(await page.innerText('#todos'), /今天没有要处理的事/);
    mode = 'badClasses';
    await reload();
    assert.match(await page.innerText('#todos'), /班级读取失败/);
    assert.doesNotMatch(await page.innerText('#todos'), /今天没有要处理的事/);
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
  });

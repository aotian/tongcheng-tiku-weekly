import { startReport, panelReviews, reportTool } from '../lib/mistake-reports.js';
import { reviewGroups } from '../lib/mistake-triage.js';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { registerRoutes } from '../lib/router.js';
import { createTools } from '../lib/tools.js';
import { reviewPanelGuard } from '../lib/review-panel.js';

async function fixture(t, source = {}) {
  const root = mkdtempSync(join(tmpdir(), 'weekly-panel-'));
  const reportId = randomUUID();
  mkdirSync(join(root, 'mistakes'));
  const file = join(root, 'mistakes', reportId + '.json');
  const input = { reportId, revision: 'test', item: 'test' };
  writeFileSync(
    file,
    JSON.stringify({ revision: 'test', pending: ['test'], questions: [], exercises: [], ...source }),
  );
  const routes = new Map();
  const service = {
    status: async () => ({ loggedIn: true, isTeacher: true, session: {} }),
    updater: { localVersion: () => 'test' },
    classes: () => [],
    myCourses: () => [],
    requireTeacher: async () => ({ userId: 'test' }),
    paperIntake: {
      store: { userDir: () => root },
      uploadImageRemote: async () => ({ url: 'https://upload.tongchengweilai.com/question-images/test.png' }),
    },
  };
  const dispose = registerRoutes(
    {
      webServer: {
        register(route) {
          routes.set(route.path, route);
          return () => routes.delete(route.path);
        },
      },
    },
    service,
  );
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://' + req.headers.host);
    const route = routes.get(url.pathname);
    if (!route) {
      res.writeHead(404);
      res.end();
      return;
    }
    if (route.handler) return route.handler(req, res);
    const result = await route.resource(new Request(url, { headers: req.headers }));
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  });
  t.after(() => {
    server.close();
    server.closeAllConnections();
    dispose();
    rmSync(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + '/tiku-weekly';
  const post = async (headers, path = 'confirm') =>
    (
      await fetch(url + '/api/mistakes/' + path, {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      })
    ).status;
  return { service, origin, url, post, read: () => JSON.parse(readFileSync(file)) };
}

test('desktop and browser fallbacks require the issuing page, host and allowed origin', () => {
  const { issue, requireReviewPanel: check } = reviewPanelGuard();
  const host = '127.0.0.1:5000',
    origin = 'http://' + host;
  const key = issue(new Request(origin));
  const headers = { host, 'x-tiku-review': 'panel', 'x-tiku-panel-key': key };
  const desktop = { 'x-tiku-panel-origin': 'dsh-app://app' };
  const validate = (h) => check({ method: 'POST', headers: { ...headers, ...h } });
  validate(desktop);
  validate({ origin });
  validate({ origin, 'sec-fetch-site': 'same-origin' });
  for (const h of [
    {},
    { origin: 'null' },
    { origin: 'https://' + host },
    { origin: origin + '1' },
    { ...desktop, host: '127.0.0.1:5001' },
    { ...desktop, origin: 'https://example.org' },
    { ...desktop, 'x-tiku-panel-origin': 'dsh-app://shell' },
    { ...desktop, 'x-tiku-panel-key': undefined },
    { ...desktop, 'x-tiku-panel-key': 'bad' },
    {
      ...desktop,
      'x-tiku-panel-key': issue(new Request(origin, { headers: { 'sec-fetch-site': 'same-origin' } })),
    },
    ...['cross-site', 'same-site', 'none', ''].map((site) => ({ ...desktop, 'sec-fetch-site': site })),
  ])
    assert.throws(() => validate(h), { status: 403, code: 'PANEL_REQUIRED' });
  for (let i = 0; i < 128; i++) issue(new Request(origin));
  assert.throws(() => validate(desktop), { status: 403 });
});

test('protected routes reject invalid proof before review or handwriting; confirmation is panel-only', async (t) => {
  const { origin, url, post, read } = await fixture(t);
  const page = await fetch(url);
  assert.match(page.headers.get('cache-control'), /no-store/);
  const getKey = async (res) => (await res.text()).match(/'X-Tiku-Panel-Key':"([a-f0-9]{64})"/)?.[1];
  const key = await getKey(page);
  assert.ok(key && key !== (await getKey(await fetch(url))));
  const base = { origin, 'x-tiku-review': 'panel', 'sec-fetch-site': 'same-origin' };
  const good = { ...base, 'x-tiku-panel-key': key };
  for (const path of ['confirm', 'handwriting', 'one-page']) {
    for (const headers of [
      base,
      { ...good, 'x-tiku-panel-key': 'bad' },
      { ...good, 'x-tiku-review': '' },
      { ...good, 'sec-fetch-site': 'cross-site' },
      { ...good, origin: 'https://example.org' },
    ])
      assert.equal(await post(headers, path), 403);
  }
  assert.equal(read().reviews, undefined);
  assert.equal(await post(good), 200);
  assert.equal(read().reviews.length, 1);
  assert.equal(read().audit.length, 1);
  assert.deepEqual(
    createTools({})
      .map((x) => x.name)
      .filter((x) => x.startsWith('tiku_weekly_mistakes_'))
      .sort(),
    ['tiku_weekly_mistakes_push', 'tiku_weekly_mistakes_render', 'tiku_weekly_mistakes_save'],
  );
});

if (process.env.WEEKLY_PANEL_CHROME)
  test('Chrome clicks the actual panel and records one synthetic confirmation', async (t) => {
    const { url, read } = await fixture(t);
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(url);
    await page.locator('#reportsOpen').click();
    const result = page.waitForResponse((r) => r.url().endsWith('/mistakes/confirm'));
    await page.getByText('没问题', { exact: true }).click();
    assert.equal((await result).status(), 200);
    assert.equal(read().reviews.length, 1);
    assert.equal(read().audit.length, 1);
  });

if (process.env.WEEKLY_PANEL_CHROME)
  test('teacher edits, approves and downloads a one-page PNG from Chrome', async (t) => {
    const { url, read } = await fixture(t, {
      subject: 'it',
      grade: '六年级',
      pending: [],
      questions: [
        {
          number: '1',
          verdict: '错',
          topic: '循环边界',
          stem: '从 1 到 5 共几个整数？',
          steps: ['末项减首项再加 1。'],
          location: '遗漏了首项。',
          studentTip: '别忘记算上首项。',
          plainReason: '列出每个数再数一次。',
        },
      ],
    });
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(url);
    await page.locator('#reportsOpen').click();
    const summary = page.getByText('试卷分析一页版', { exact: true });
    await summary.click();
    const submit = page.getByText('老师确认并导出 PNG', { exact: true });
    await submit.waitFor();
    assert.ok(await submit.isDisabled());
    await page.getByText('全部看完，审核通过', { exact: true }).click();
    await page.getByText('已整份审核', { exact: true }).waitFor();
    await summary.click();
    const editor = page.locator('#reviewItems details').filter({ hasText: '试卷分析一页版' });
    await editor.getByLabel('教材版本').fill('沪科版');
    assert.equal(await editor.getByLabel('学生姓名', { exact: false }).inputValue(), '');
    await editor.getByLabel('学习观察').fill('计算正确，需检查边界。');
    const before = read();
    const result = page.waitForResponse((r) => r.url().endsWith('/mistakes/one-page'));
    await submit.click();
    assert.equal((await result).status(), 200);
    const image = editor.locator('img');
    await image.waitFor();
    assert.equal(
      await image.evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth;
      }),
      2160,
    );
    const download = page.waitForEvent('download');
    await editor.getByText('下载一页版 PNG').click();
    assert.equal((await download).suggestedFilename(), '试卷分析.png');
    assert.deepEqual(read(), before);
  });

async function simulated(t, multi = false) {
  const root = mkdtempSync(join(tmpdir(), 'review-35-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const service = {
    requireTeacher: async () => ({ userId: 'test', host: 'https://fixture.test', token: 'fixture' }),
    assertClassUsable: async () => ({ schoolId: 'school' }),
    paperIntake: { store: { userDir: () => root } },
  };
  const topic = '长方形的周长';
  const reportId = startReport(
    service,
    'test',
    [],
    [{ id: 781, name: topic, isLeaf: true }],
    [],
    JSON.stringify(['class', 'student', 'math']),
  );
  const questions = Array.from({ length: 35 }, (_, i) => {
    const number = String(i + 1),
      wrong = i < 14,
      length = i + 6,
      answer = String((length + 3) * 2);
    return {
      number,
      stem: '长方形长 ' + length + ' 厘米，宽 3 厘米，周长是多少厘米？',
      geometry: true,
      topic,
      plainTopic: '算长方形的周长',
      verdict: wrong ? '错' : i === 14 ? '未批改' : '对',
      answer,
      original: wrong ? String(length + 3) : answer,
      correction: '无',
      verification: '两条长边加两条宽边，得到 ' + answer + ' 厘米。',
      redMark: i === 0 ? '√' : i === 3 || i === 14 ? '无' : wrong ? '×' : '√',
      ...(wrong
        ? {
            causes: ['审题错误'],
            location: '只算了一条长边和一条宽边',
            steps: ['先把长和宽相加，再把和乘 2。'],
            studentTip: '别忘了把 ' + (length + 3) + ' 再乘 2。',
          }
        : {}),
    };
  });
  Object.assign(questions[3], { points: 2, score: 2 });
  questions[14].unclear = true;
  const exercises = questions.slice(0, 14).flatMap((q) =>
    [40, 60].map((x) => ({
      forQuestion: q.number,
      topic,
      source: '自拟',
      prompt: '长方形长 ' + (x + Number(q.number)) + ' 厘米，宽 2 厘米，周长是多少厘米？',
      answer: String((x + Number(q.number) + 2) * 2),
      figureFree: true,
    })),
  );
  const record = {
    title: '四年级数学 · 周长练习',
    examId: 'exam',
    subject: 'math',
    questions,
    exercises,
    pending: [],
  };
  const base = 'https://upload.tongchengweilai.com/question-images/';
  const { diagram } = await import('../lib/mistake-media.js');
  const png = (
    await diagram(
      {
        points: { A: [0, 0], B: [6, 0], C: [6, 3], D: [0, 3] },
        segments: [
          ['A', 'B'],
          ['B', 'C'],
          ['C', 'D'],
          ['D', 'A'],
        ],
        caption: '模拟题图',
      },
      '长方形',
    )
  ).inline.split(',')[1];
  const actual = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, req) => {
    const u = new URL(url);
    if (u.hostname === '127.0.0.1') return actual(url, req);
    if (u.pathname === '/api/teacher/resources')
      return Response.json({
        schoolId: 'school',
        total: 1,
        items: [{ id: 'exam', owner_scope: 'school', school_id: 'school' }],
      });
    if (u.pathname === '/api/teacher/exam-preview')
      return Response.json({
        exam: { id: 'exam', school_id: 'school' },
        links: questions.map((q) => ({ problem_id: q.number })),
        questions: questions.map((q) => ({
          id: q.number,
          school_id: q.number === '3' ? 'other' : 'school',
          content: q.stem,
          images: multi && q.number === '4' ? [base + 'a.png', base + 'b.png'] : [base + q.number + '.png'],
        })),
      });
    if (!String(url).startsWith(base)) throw Error('unexpected URL');
    return new Response(Buffer.from(png, 'base64'), { headers: { 'Content-Type': 'image/png' } });
  });
  const blind = [];
  let images = 0;
  const llm = {
    resolveModelInfo: async () => ({ inputModalities: ['image'] }),
    prepareCall: async () => ({
      config: {},
      async *stream({ messages, system }) {
        const data = JSON.parse(messages[0].content[0].text);
        const cause = system.includes('supported');
        if (!cause) blind.push(...data);
        images += messages[0].content.filter((b) => b.type === 'image').length;
        yield {
          type: 'text-delta',
          text: JSON.stringify(
            data.map(({ number }) =>
              cause
                ? { number, supported: number !== '5' }
                : {
                    number,
                    answer: String(2 * (Number(number) + 8) + (number === '2' ? 1 : 0)),
                    verification: '按四条边依次相加复核。',
                  },
            ),
          ),
        };
      },
    }),
  };
  const tool = createTools(service, llm, {
    saveImage: async ({ data }) => {
      assert.ok(data.length);
      return { attachmentId: 'fixture' };
    },
  }).find((t) => t.name === 'tiku_weekly_mistakes_save');
  const result = await tool.execute(
    { reportId, record },
    { agent: { options: { provider: 'mock', model: 'mock' }, session: { id: 'mock' } } },
  );
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(images, multi ? 33 : 34);
  assert.deepEqual(
    blind,
    questions.filter((q) => !multi || q.number !== '4').map(({ number, stem }) => ({ number, stem })),
  );
  const read = () => JSON.parse(readFileSync(join(root, 'mistakes', reportId + '.json')));
  return { read, service, reportId, record };
}

test('35 题 14 错：盲算、校区过滤、分组核对和审核门禁', async (t) => {
  const { read, reportId, service } = await simulated(t, true);
  const r = read(),
    groups = reviewGroups(r);
  assert.ok(r.questions.every(q=>q.knowledgeId==='781'));
  assert.equal(Object.keys(r.media).length, 12);
  assert.equal(r.media['original:15'], undefined);
  assert.equal(r.media['original:3'], undefined);
  for (const [i, pattern] of [
    [0, /红笔不一致/],
    [1, /两次验算/],
    [2, /原题图/],
    [3, /没有红笔.*得分对不上.*点选/],
    [4, /错因/],
    [14, /未批改.*手写/],
  ])
    assert.match(groups[i].reasons.join(' '), pattern);
  const panel = (patch) => panelReviews(service, { reportId, revision: read().revision, ...patch });
  await assert.rejects(panel({ approve: true }), /逐项/);
  await assert.rejects(panel({ number: '2', group: groups[1].reasons[0] }), /明确选择/);
  await assert.rejects(panel({ number: '4', group: groups[3].reasons[0], image: 7 }), /点选/);
  await panel({ number: '4', group: groups[3].reasons[0], image: 1 });
  assert.match(read().media['original:4'][0].url, /b.png$/);
  await assert.rejects(reportTool(service, 'render', { reportId, audience: 'student' }));
  await assert.rejects(reportTool(service, 'push', { reportId, confirm: true }));
});

if (process.env.WEEKLY_PANEL_CHROME)
  test('Chrome 测量 35 题 14 错审核点击次数', async (t) => {
    const sim = await simulated(t);
    const { url, read } = await fixture(t, sim.read());
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 940, height: 1200 } });
    page.setDefaultTimeout(6000);
    await page.goto(url);
    await page.evaluate(() => {
      window.clicks = 0;
      document.addEventListener('click', () => window.clicks++, true);
    });
    await page.locator('#reportsOpen').click();
    const row = page.locator('#reviewItems>section');
    const approve = row.getByText('全部看完，审核通过', { exact: true });
    await approve.waitFor();
    assert.ok(await approve.isDisabled());
    assert.deepEqual(await row.locator('.tr-list').evaluateAll((ds) => ds.map((d) => d.open)), [true, false]);
    assert.equal(await row.locator('.tr-list:nth-of-type(2) article').count(), 29);
    await row.evaluate(async (el) => Promise.all([...el.querySelectorAll('img')].map((img) => img.decode())));
    if (process.env.REVIEW_SHOT) await row.screenshot({ path: process.env.REVIEW_SHOT });
    for (let i = 0; i < 6; i++) {
      assert.equal(await row.locator('article:visible').count(),1);
      const card = row.locator('article:visible').first();
      if (i === 1) await card.locator('input[type=radio]').first().click();
      const response = page.waitForResponse((r) => r.url().endsWith('/mistakes/confirm'));
      await card.getByText('没问题', { exact: true }).click();
      assert.equal((await response).status(), 200);
      await row.getByText('需要你看 · ' + (5 - i), { exact: true }).waitFor();
    }
    await approve.click();
    await row.getByText('已整份审核', { exact: true }).waitFor();
    assert.equal(read().approval.manual, 6);
    assert.equal(read().approval.automatic, 29);
    assert.equal(read().approval.userId, 'test');
    assert.equal(await page.evaluate(() => window.clicks), 9);
  });

test('独立验算不可用时转人工，旧版已审核报告不丢状态', async (t) => {
  const { service, reportId, record, read } = await simulated(t);
  record.title += '（改）';
  const tool = createTools(service).find((t) => t.name === 'tiku_weekly_mistakes_save');
  assert.ok((await tool.execute({ reportId, record })).ok);
  assert.equal(read().modelWarning,'当前没有可用的模型，本次未自动复核');
  assert.equal(read().pending.filter((p) => p.includes('未取得独立验算结果')).length, 2);
  assert.equal(read().questions.filter((q) => q.basis).length, 32);
  const old = await fixture(t, { approvedAt: '2026-01-01', reviews: [{ item: 'test' }] });
  const before = old.read();
  const [row] = await (await fetch(old.url + '/api/mistakes/reviews')).json().then((v) => v.data ?? v);
  assert.equal(row.approvedAt, before.approvedAt);
  assert.deepEqual(old.read(), before);
});

if (process.env.WEEKLY_PANEL_CHROME)
  test('Chrome 选整图和拖动裁剪均可保存，重开审核', async (t) => {
    const sim = await simulated(t);
    const { url, read } = await fixture(t, { ...sim.read(), pending: [], approvedAt: '2026-01-01' });
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(7000);
    await page.goto(url);
    await page.locator('#reportsOpen').click();
    await page.locator('.tr-list >summary').last().click();
    const card = page.locator('.tr-card:visible').first();
    const buffer = Buffer.from(read().media['original:1'][0].inline.split(',')[1], 'base64');
    for (const drag of [false, true]) {
      await card.getByText('补图或换图').click();
      await card
        .locator('input[type=file]')
        .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer });
      const canvas = card.locator('canvas');
      await canvas.waitFor();
      await canvas.press('Shift+ArrowLeft');
      await canvas.press('ArrowRight');
      await canvas.press('Home');
      if (drag) {
        await canvas.scrollIntoViewIfNeeded();
        const { x, y, width, height } = await canvas.boundingBox();
        await page.mouse.move(x + 10, y + 10);
        await page.mouse.down();
        await page.mouse.move(x + width / 2, y + height / 2, { steps: 5 });
        await page.mouse.up();
      }
      const response = page.waitForResponse((r) => r.url().endsWith('/mistakes/confirm'));
      await card.getByText('保存题图').click();
      assert.equal((await response).status(), 200);
      await page.locator('.tr-card:visible canvas').first().waitFor({ state: 'hidden' });
      const q = read().questions[0];
      assert.equal(read().approvedAt, null);
      assert.equal(q.crop.w < buffer.readUInt32BE(16), drag);
      assert.ok(await page.getByText('全部看完，审核通过', { exact: true }).isDisabled());
    }
  });

test('选择复核结果后保留两次原始验算，重新修改撤销审核', async (t) => {
  const { read, reportId, service } = await simulated(t);
  const panel = (patch) => panelReviews(service, { reportId, revision: read().revision, ...patch });
  for (const g of reviewGroups(read()).filter((g) => !g.done)) {
    await panel({
      number: g.number,
      group: g.reasons[0],
      ...(g.number === '2' ? { answer: '21', verification: g.second.verification } : {}),
    });
  }
  const q = read().questions[1];
  assert.deepEqual([q.first.answer, q.second.answer, q.answer], ['20', '21', '21']);
  assert.ok(q.needsUpdate);
  await assert.rejects(panel({ approve: true }), /更新/);
  const group = reviewGroups(read())[1].reasons[0];
  await assert.rejects(panel({ number: '2', group }), /重新填写/);
  await panel({
    number: '2',
    group,
    update: true,
    steps: ['核实修订后的边长，再把四条边相加。'],
    causes: ['计算错误'],
    location: '漏算了第二组边',
  });
  await panel({ approve: true });
  const signed = read();
  assert.equal(signed.audit.at(-1).time, signed.approvedAt);
  assert.equal(signed.audit.at(-1).manual, 6);
  await panel({ edit: 'reopen', number: '10' });
  assert.equal(read().approvedAt, null);
  await assert.rejects(panel({ approve: true }), /逐项/);
  await assert.rejects(reportTool(service, 'render', { reportId, audience: 'parent' }));
});

import { equivalent } from '../lib/mistake-equality.js';
import { triage } from '../lib/mistake-triage.js';
import { reviewer, batches } from '../lib/mistake-recheck.js';
import { originals } from '../lib/mistake-originals.js';

test('等价格式、多解、单位、选项与不可覆盖的不同答案', () => {
  for (const [a, b] of [
    [' $－２。$ ', '-2'],
    ['\\frac{1}{2}', '1/2'],
    ['\\sqrt{3}', '√3'],
    ['x=2', '2'],
    ['3 米', '3'],
    ['3或9', '9、3'],
    ['0.5', '1/2'],
  ])
    assert.equal(equivalent({ stem: '长度为多少米？' }, a, b), true, a);
  for (const [a, b] of [
    ['k>0', 'k>3'],
    ['√2/2', '√2'],
    ['3米', '3'],
    ['2', '-2'],
    ['9、3', '3'],
    ['3米', '3厘米'],
  ])
    assert.equal(equivalent({ stem: '单位为厘米' }, a, b), false, a);
  assert.equal(equivalent({ type: '单项选择' }, 'Ｂ．选项说明', 'B'), true);
  assert.equal(equivalent({ type: '选择题' }, 'B. √2', 'A. √2'), false);
});

test('每批至多三题，截断、坏 JSON 只重试一次，超时退出', async () => {
  for (const cut of [true, false]) {
    const sizes = [];
    const engine = reviewer(
      {
        prepareCall: async () => ({
          config: {},
          async *stream({ messages }) {
            const data = JSON.parse(messages[0].content[0].text);
            sizes.push(data.length);
            yield { type: 'text-delta', text: cut ? '[]' : '{' };
            yield { type: 'finish', reason: { kind: cut ? 'max-tokens' : 'stop' } };
          },
        }),
      },
      { agent: { options: {}, session: {} } },
    );
    const r = await batches(
      [1, 2, 3, 4].map((number) => ({ number: String(number) })),
      engine,
      'solve',
      { signal: AbortSignal.timeout(1000) },
    );
    assert.equal(r.size, 0);
    assert.deepEqual(sizes, [3, 1, 1, 1, 1, 1]);
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20);
  try {
    assert.equal(
      (await batches([{ number: '1' }], () => new Promise(() => {}), 'solve', { signal: abort.signal })).size,
      0,
    );
  } finally {
    clearTimeout(timer);
  }
});

test('只入题库的同校原卷读图，草稿与题库双重匹配，跨校或题干变化不使用', async (t) => {
  const paper = { id: 'p', title: '模拟卷', executionStatus: 'done', classId: 'g' };
  const store = {
    list: () => [paper],
    load: () => ({
      ...paper,
      commitOnly: true,
      questions: [{ id: 'a', originalNo: '1', content: '如图，求面积' }],
      execution: { status: 'done', questionIdMap: { a: 'q1' } },
    }),
  };
  const service = { paperIntake: { store }, assertClassUsable: async () => ({ schoolId: 'school' }) };
  const row = {
    owner_scope: 'school',
    school_id: 'school',
    id: 'q1',
    content: '如图，求面积',
    images: ['https://upload.tongchengweilai.com/question-images/figure.png'],
  };
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).includes('/question-images/'))
      return new Response('mock', { headers: { 'Content-Type': 'image/png' } });
    assert.equal(new URL(url).searchParams.get('q'), 'q1');
    return Response.json({ schoolId: 'school', items: [row] });
  });
  const get = () =>
    originals(
      service,
      { userId: 't', host: 'https://example.invalid', token: 'test' },
      { classId: 'g', questions: [{ number: '1', stem: '如图，求面积' }] },
      { draftId: 'p', questions: [{}] },
    );
  assert.equal((await get()).get('1')[0].role, 'original');
  row.school_id = 'other';
  assert.equal((await get()).size, 0);
  row.school_id = 'school';
  row.content = '另一个题干';
  assert.equal((await get()).size, 0);
});

test('选择性语义判断，红笔回退及开放题不做文本比对', async () => {
  const questions = [
    '求证：两角相等',
    '画出旋转后的图形',
    '如图求面积',
    '如图求角度',
    '化简多项式',
    '计算',
  ].map((stem, i) => ({
    number: String(i),
    stem,
    verdict: '对',
    answer: i === 4 ? '(a+b)²' : '2',
    original: i < 2 ? '过程略' : i === 4 ? '(a+b)²' : '2',
    redMark: i === 3 ? '' : '√',
  }));
  const r = { questions, pending: [] };
  let calls = 0;
  await triage(r, r, async (rows, mode) => {
    if (mode === 'compare') {
      calls++;
      assert.deepEqual(
        rows.map((x) => x.number),
        ['second:4'],
      );
      return rows.map((x) => ({ number: x.number, equivalent: true }));
    }
    assert.deepEqual(
      rows.map((x) => x.number),
      ['4', '5'],
    );
    return rows.map((x) => ({
      number: x.number,
      answer: x.number === '4' ? 'a²+2ab+b²' : '3',
      verification: '代入计算',
    }));
  });
  assert.equal(calls, 1);
  assert.deepEqual(
    reviewGroups(r)
      .filter((g) => !g.done)
      .map((q) => q.number),
    ['3', '5'],
  );
  for (const q of questions.slice(0, 3)) assert.equal(q.basis, '依据红笔，未独立验算');
});

async function entrancePaper() {
  const { diagram } = await import('../lib/mistake-media.js');
  const img = await diagram(
    {
      points: { A: [0, 0], B: [4, 0], C: [4, 4], D: [0, 4] },
      segments: [
        ['A', 'B'],
        ['B', 'C'],
        ['C', 'D'],
        ['D', 'A'],
        ['A', 'C'],
      ],
      caption: '正方形及其对角线',
    },
    '正方形',
  );
  const bank = new Map(),
    media = {},
    reference = new Map(),
    questions = [];
  for (let i = 1; i <= 35; i++) {
    const number = String(i),
      wrong = i <= 14,
      edge = i + 1;
    let stem = '如图，正方形 ABCD 边长为 $' + edge + '$，求对角线 $AC$ 的长。',
      answer = edge + '√2',
      expected = edge + '\\sqrt{2}',
      original = wrong ? String(edge) : answer;
    if (i === 1) {
      stem = '如图，正方形对角线 $AC=1$，求边长。';
      answer = '√2';
      expected = '\\frac{\\sqrt{2}}{2}';
      original = '1';
    }
    if (i === 2) {
      stem = '如图，求 $\\sin\\angle BAC$。';
      answer = '\\frac{\\sqrt{2}}{2}';
      expected = '√2/2';
    }
    if (i === 3) {
      stem = '如图，正方形的周长为 $12$ 米，边长是多少米？';
      answer = '3 米';
      expected = '3';
    }
    if (i >= 5 && i <= 21) {
      const cases = [
        ['正方形 ABCD 的对角线为 6，面积是多少？', '18'],
        ['正方形 ABCD 的面积为 18，求边长。', '3√2'],
        ['点 P 在正方形对角线 AC 上，AB=4，求 PB+PD 的最小值。', '4√2'],
        ['正方形边长为 3，求其外接圆半径。', '3√2/2'],
        ['正方形边长为 2，求 △ABC 的内切圆半径。', '2-√2'],
        ['正方形的面积为 8，求其对角线长度。', '4'],
        ['求正方形中 ∠BAC 的余弦值。', '√2/2'],
        ['点 P 是 AC 的中点，AB=6，求 △ABP 面积。', '9'],
        ['边长为 8 的正方形中，B 到 AC 的距离是多少？', '4√2'],
        ['对角线长为 10，求正方形的周长。', '20√2'],
        ['将正方形沿 AC 折叠，点 B 与哪一点重合？', 'D'],
        ['若正方形的边长扩大为原来的 3 倍，△ABC 面积变为原来的几倍？', '9'],
        ['A 为原点，B(4,0)，C 在第一象限，求直线 AC 的斜率。', '1'],
        ['边长为 6，P 为 BC 中点，求 AP。', '3√5'],
        ['边长为 4，P 是 AC 的中点，求 PA 的平方。', '8'],
        ['沿 AC 将正方形分成两个三角形，求两者面积之比。', '1:1'],
        ['正方形中 AC=8，求 AB 与 BC 的乘积。', '32'],
      ];
      const [task, result] = cases[i - 5];
      stem = '如图，' + task;
      answer = result;
      expected = result;
      original = wrong ? '0' : answer;
    }
    if (i === 22 || i === 23) {
      stem = i === 22 ? '如图，求证：△ABC 与 △ADC 全等。' : '如图，作图：画出关于 AC 对称的点。';
      answer = '见证明或作图';
      original = '过程正确';
    }
    if (i > 23) {
      const algebra = [
        ['若一次函数 $y=kx+2$ 随 x 增大而增大，求 k 的范围。', 'k>3', 'k>0'],
        ['解 $x^2-12x+27=0$。', '3或9', '9、3'],
        ['化简 $\\sqrt{12}/2$。', '√3', '\\sqrt{3}'],
        ['化简 $\\frac{2}{4}$。', '1/2', '\\frac{1}{2}'],
        ['解方程 $2x+3=7$。', 'x=2', '2'],
        ['求 $y=(x-3)^2+5$ 的最小值。', '5', '5'],
        ['计算 $\\sqrt{8}-\\sqrt{2}$。', '√2', '√2'],
        ['求 $y=x^2-6x+5$ 的对称轴。', 'x=3', 'x=3'],
        ['求反比例函数 $y=6/x$ 在 $x=2$ 时的值。', '3', '3'],
        ['计算 $(-2)^3$。', '-8', '－８'],
        ['解 $x^2=16$。', '-4或4', '4、-4'],
        ['求 $\\sin30°+\\cos60°$ 的值。', '1', '1'],
      ];
      [stem, answer, expected] = algebra[i - 24];
      original = answer;
    } else {
      bank.set(number, [img]);
      if (wrong) media['original:' + number] = [img];
    }
    reference.set(number, expected);
    questions.push({
      number,
      stem,
      answer,
      original,
      verdict: wrong ? '错' : '对',
      redMark: i === 2 ? '√' : i === 3 ? '' : wrong ? '×' : '√',
      verification: i === 1 ? '首次验算得到 $\\sqrt{2}$。' : '代入原式核验所得结果。',
      correction: '无',
      topic: '图形与代数',
      ...(wrong
        ? {
            causes: ['计算错误'],
            steps: [i === 1 ? '由 $AC^2=2AB^2$ 求解。' : '根据题设列式并代入计算。'],
            location: '计算结果与题设不符',
          }
        : {}),
    });
  }
  const r = { subject: 'math', title: '中考数学 · 综合模拟卷', questions, media, exercises: [], pending: [] };
  let count = 0;
  const solve = async (rows, mode, { images }) => {
    if (mode === 'cause') return rows.map((q) => ({ number: q.number, supported: q.number !== '4' }));
    if (mode === 'compare') return rows.map((q) => ({ number: q.number, equivalent: false }));
    assert.ok(rows.length <= 3);
    return rows.map((q) => {
      if (images.has(q.number)) count++;
      return {
        number: q.number,
        answer: reference.get(q.number),
        verification: q.number === '1' ? '$AB=\\frac{\\sqrt{2}}{2}$，平方后为 $1/2$。' : '独立计算并代入。',
      };
    });
  };
  solve.images = async () => true;
  await triage(r, r, solve, { bank });
  assert.equal(count, 21);
  assert.equal(questions.filter((q) => q.verdict === '错').length, 14);
  const manual = reviewGroups(r)
    .filter((g) => !g.done)
    .map((g) => g.number);
  assert.deepEqual(manual, ['1', '2', '3', '4', '24']);
  return r;
}
test('中考模拟 35 小题 / 14 错 / 23 带图，人工 5 题，故意错答均被拦截', entrancePaper);

if (process.env.WEEKLY_PANEL_CHROME)
  test('Chrome 离线公式、题图及解法', async (t) => {
    const { url } = await fixture(t, await entrancePaper());
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 940, height: 1280 }, deviceScaleFactor: 1.5 });
    page.setDefaultTimeout(7000);
    await page.goto(url);
    await page.locator('#reportsOpen').click();
    const row = page.locator('#reviewItems>section');
    const first = row.locator('.tr-card').first();
    await first.getByText('查看解法', { exact: true }).click();
    assert.ok((await first.locator('math').count()) >= 5);
    await first
      .locator('img')
      .first()
      .evaluate((img) => img.decode());
    if (process.env.MATH_SHOT) await row.screenshot({ path: process.env.MATH_SHOT });
  });

test('原卷按 originalNo 和公共题干交叉核对，图号不明保留选择', async () => {
  const { matchPaper, chooseFigures, matchesStem } = await import('../lib/paper-match.js');
  const paper = { questions: [{ number: '19', stem: '如图，点 A 的坐标为 (−1,4)，函数值为 $2$。' }] };
  const q = { number: '19(2)①', stem: '如图，点A的坐标为(-1,4)，函数值为2。\n（2）① 观察图2求解。' };
  assert.equal(matchPaper(q, paper), paper.questions[0]);
  assert.equal(matchPaper({ ...q, number: '22(2)' }, paper), undefined);
  assert.equal(matchPaper({ ...q, stem: q.stem.replace('-1', '1') }, paper), undefined);
  assert.equal(matchesStem('求直角三角形的高', '求长方形的周长'), false);
  const figures = [{ caption: '图1' }, { caption: '图2' }];
  assert.deepEqual(chooseFigures(q, figures), [figures[1]]);
  assert.deepEqual(chooseFigures(q, ['a', 'b']), ['a', 'b']);
});
test('审核时选不同标题批次，重新核对关联小问，自动补图，不覆盖人工疑问', async (t) => {
  const { rematch } = await import('../lib/mistake-rematch.js');
  const { candidates } = await import('../lib/mistake-originals.js');
  const stem = '如图，求正方形的面积。';
  const draft = {
    id: 'only',
    classId: 'g',
    title: '外部录入',
    executionStatus: 'done',
    commitOnly: true,
    execution: { status: 'done', destination: 'school', questionIdMap: { a: 'id' } },
    questions: [{ id: 'a', originalNo: '22', content: stem }],
  };
  const seen = [];
  const solve = async (rows, mode, { images }) =>
    rows.map(({ number }) => {
      if (mode === 'solve') {
        seen.push([number, images.get(number).length]);
        return { number, answer: '8', verification: '模拟验算结果一致' };
      }
      return { number, supported: true };
    });
  solve.images = async () => true;
  const service = {
    reviewSolver: () => solve,
    assertClassUsable: async () => ({ schoolId: 'school' }),
    paperIntake: { store: { list: () => [draft], load: () => draft } },
  };
  const ctx = { userId: 't', host: 'https://example.invalid', token: 'mock' };
  let multi = false;
  const base = 'https://upload.tongchengweilai.com/question-images/';
  t.mock.method(globalThis, 'fetch', async (url) =>
    String(url).includes('/question-images/')
      ? new Response('mock', { headers: { 'content-type': 'image/png' } })
      : Response.json({
          schoolId: 'school',
          items: [
            {
              owner_scope: 'school',
              school_id: 'school',
              id: 'id',
              content: stem,
              images: multi ? [base + '1.png', base + '2.png'] : [base + '1.png'],
            },
          ],
        }),
  );
  const number = '22(2)';
  const record = {
    title: '不同标题',
    classId: 'g',
    reviews: [],
    pending: ['第22(2)题原题图待核对', '第22(2)题：老师要求修改'],
    questions: [
      { number, stem: stem + '\n(2) 求边长。', original: '6', answer: '8', verdict: '错', redMark: '×' },
      { number: '22(3)', stem: '其他内容', verdict: '错' },
    ],
  };
  assert.equal(candidates(service, 't', 'g')[0].draftId, 'only');
  const run = (edit) => rematch(service, ctx, record, edit, () => {});
  await run({ edit: 'paper', draftId: 'only' });
  assert.deepEqual(seen, [[number, 1]]);
  assert.equal(record.draftId, 'only');
  assert.ok(record.media['original:' + number]);
  assert.ok(record.pending.includes('第22(2)题：老师要求修改'));
  assert.ok(record.pending.includes('第22(3)题：原卷题号或题干未核实'));
  assert.ok(!record.pending.includes('第22(2)题原题图待核对'));
  multi = true;
  await run({ edit: 'paper', draftId: 'only' });
  assert.equal(record.questions[0].bankChoices.length, 2);
  await run({ edit: 'figure', number, image: 1 });
  assert.equal(record.media['original:' + number][0].url, base + '2.png');
  assert.equal(seen.length, 2);
  solve.images = async () => false;
  multi = false;
  await run({ edit: 'paper', draftId: 'only' });
  assert.deepEqual(record.visionBlocked, [number]);
  assert.equal(seen.length, 2);
});
test('红笔勾叉和答案均填无时不产生批改依据', async () => {
  const { triage } = await import('../lib/mistake-triage.js');
  const r = {
    pending: [],
    questions: [
      {
        number: '1',
        verdict: '错',
        redMark: '无',
        redAnswer: '无',
        stem: '如图求高',
        answer: '2',
        original: '1',
      },
    ],
  };
  await triage(r, r, async () => []);
  assert.ok(r.pending.some((p) => p.includes('没有红笔')));
  assert.equal(r.questions[0].basis, undefined);
});

if (process.env.WEEKLY_PANEL_CHROME)
  test('Chrome 选本班原卷后自动复核，重开面板记住选择，显示图片能力限制', async (t) => {
    const stem = '如图，正方形边长 2，求面积。';
    const { url, read, service } = await fixture(t, {
      classId: 'g',
      subject: 'math',
      title: '核对样卷',
      pending: ['第22(2)题原题图待核对'],
      questions: [
        {
          number: '22(2)',
          stem,
          verdict: '错',
          answer: '4',
          original: '2',
          redMark: '×',
          steps: ['边长相乘。'],
          causes: ['计算错误'],
        },
      ],
    });
    const draft = {
      id: 'batch001',
      classId: 'g',
      executionStatus: 'done',
      commitOnly: true,
      title: '录入样卷',
      questions: [{ id: 'a', originalNo: '22', content: stem }],
      execution: { status: 'done', questionIdMap: { a: 'bankid' } },
    };
    Object.assign(service.paperIntake.store, { list: () => [draft], load: () => draft });
    service.requireTeacher = async () => ({ userId: 'test', host: 'https://fixture.test', token: 'mock' });
    service.assertClassUsable = async () => ({ schoolId: 'school' });
    const solve = async (rows) => rows.map(({ number }) => ({ number, supported: true }));
    solve.images = async () => false;
    service.reviewSolver = () => solve;
    const fetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      const u = new URL(url);
      if (u.hostname === '127.0.0.1') return fetch(url, opts);
      if (u.hostname === 'upload.tongchengweilai.com')
        return new Response('mock', { headers: { 'content-type': 'image/png' } });
      return Response.json({
        schoolId: 'school',
        items: [
          {
            id: 'bankid',
            school_id: 'school',
            owner_scope: 'school',
            content: stem,
            images: ['https://upload.tongchengweilai.com/question-images/22.png'],
          },
        ],
      });
    });
    const { chromium } = createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(url);
    await page.locator('#reportsOpen').click();
    const select = page.getByLabel('本班原卷');
    await select.selectOption('batch001');
    await page.getByText(/当前模型看不了图，影响 1 题/).waitFor();
    assert.equal(read().draftId, 'batch001');
    assert.equal(read().approvedAt, null);
    assert.ok(read().media['original:22(2)']);
    await page.reload();
    await page.locator('#reportsOpen').click();
    assert.equal(await select.inputValue(), 'batch001');
  });

test('盲算隔离不同大题的图片，同一大题小问可以一起验算', async () => {
  const rows = ['1', '2', '19(1)', '19(2)①', '22(2)'].map((number) => ({ number }));
  const groups = [];
  await batches(
    rows,
    async (part) => {
      groups.push(part.map((q) => q.number));
      return part.map((q) => ({ ...q, answer: '2', verification: '1+1=2' }));
    },
    'solve',
    { signal: AbortSignal.timeout(2000), images: new Map(rows.slice(2).map((q) => [q.number, [{}]])) },
  );
  assert.deepEqual(groups, [['1', '2'], ['19(1)', '19(2)①'], ['22(2)']]);
});

test('单题复核仅接受题号对应的对象，可读取数值零', async () => {
  const engine = reviewer(
    {
      prepareCall: async () => ({
        config: {},
        async *stream() {
          yield { type: 'text-delta', text: JSON.stringify({ number: 1, verification: '1-1=0', answer: 0 }) };
        },
      }),
    },
    { agent: { options: {}, session: { id: 'test' } } },
  );
  const res = await batches([{ number: '1' }], engine, 'solve', { signal: AbortSignal.timeout(1000) });
  assert.equal(res.get('1').answer, '0');
  assert.equal(
    (await batches([{ number: '2' }], engine, 'solve', { signal: AbortSignal.timeout(1000) })).size,
    0,
  );
});

async function disagreement(overrides = {}, second = '3', third = '2') {
  const q = {
    number: '1',
    stem: '计算 1+1',
    original: '2',
    answer: '2',
    verification: '第一遍计算',
    verdict: '对',
    redMark: '无',
    ...overrides,
  };
  const record = { questions: [q], pending: [] };
  const limit = new AbortController();
  const blind = [];
  await triage(
    record,
    record,
    async (rows, mode, opts) => {
      if (mode !== 'solve') return [{ number: '1', supported: true }];
      if (opts.independent) {
        blind.push(...rows);
        if (third === 'timeout') {
          limit.abort();
          return new Promise(() => {});
        }
      }
      return [{ number: '1', answer: opts.independent ? third : second, verification: '独立计算' }];
    },
    { signal: limit.signal },
  );
  return { q, blind, reasons: record.pending.join('/') };
}
test('明确红笔与首答和判定一致，保留不同的复核过程', async () => {
  const { q, blind, reasons } = await disagreement({ redMark: '√', redAnswer: '2' });
  assert.equal(q.basis, '依据红笔，复核结果不同');
  assert.equal(q.first.answer, '2');
  assert.equal(q.second.answer, '3');
  assert.equal(reasons, '');
  assert.equal(blind.length, 0);
  assert.match((await disagreement({ redMark: '√' })).reasons, /两次验算不一致/);
  assert.match((await disagreement({ redMark: '×', redAnswer: '2' })).reasons, /红笔/);
});
test('无红笔判对独立三验只收到题号题干，支持首答才自动', async () => {
  const { q, blind, reasons } = await disagreement();
  assert.deepEqual(blind, [{ number: '1', stem: '计算 1+1' }]);
  assert.equal(q.basis, '三次验算，两次一致');
  assert.equal(reasons, '');
  assert.match((await disagreement({}, '3', '4')).reasons, /两次验算不一致/);
  assert.equal((await disagreement({ original: '4' })).blind.length, 0);
});
test('无红笔错题不三验', async () => {
  const { blind, reasons } = await disagreement({ verdict: '错', original: '1' });
  assert.equal(blind.length, 0);
  assert.match(reasons, /没有红笔，判为错/);
});
test('两个结果都与红笔不同留给老师', async () => {
  const { blind, reasons } = await disagreement({ redAnswer: '4' });
  assert.match(reasons, /红笔/);
  assert.equal(blind.length, 0);
});
test('三验共享整卷截止信号，超时转人工', async () => {
  const { q, reasons } = await disagreement({}, '3', 'timeout');
  assert.match(reasons, /第三次验算未完成/);
  assert.equal(q.basis, undefined);
});
test('首答与学生同错，三验算对不能放过', async () => {
  const { q, reasons } = await disagreement({ original: '3', answer: '3' }, '2', '2');
  assert.equal(q.third.answer, '2');
  assert.equal(q.basis, undefined);
  assert.match(reasons, /两次验算不一致/);
});

test('单个量可以省略名称，多量保持变量和值的对应关系', () => {
  assert.equal(equivalent({ stem: '求BC的长，单位米' }, 'BC=4.4米', '4.4'), true);
  assert.equal(equivalent({}, 'S=48', '48'), true);
  assert.equal(equivalent({}, 'x=2', 'y=2'), false);
  const q = { stem: '求 $x$ 和 $y$ 的值' };
  assert.equal(equivalent(q, 'x=2', '2'), false);
  assert.equal(equivalent(q, 'x=2,y=3', 'y=3，x=2'), true);
  assert.equal(equivalent(q, 'x=2,y=3', 'y=2，x=3'), false);
});
test('同单位别名归一，长度、面积和单位量级不能混淆', () => {
  for (const [a, b] of [
    ['米', 'm'],
    ['厘米', 'cm'],
    ['平方厘米', 'cm²'],
    ['平方米', 'm^{2}'],
    ['立方毫米', 'mm³'],
  ])
    assert.equal(equivalent({}, '4.4' + a, '4.4' + b), true);
  assert.equal(equivalent({ stem: '单位cm²' }, '48平方厘米', '48'), true);
  assert.equal(equivalent({}, '4.4米', '4.4厘米'), false);
  assert.equal(equivalent({}, '48cm²', '48cm'), false);
});
test('只有题目要求取近似值才能忽略约或近似号', () => {
  for (const a of ['约4.4', '≈4.4', 'BC≈4.4']) {
    assert.equal(equivalent({ stem: '结果精确到0.1米' }, a, '4.4'), true);
    assert.equal(equivalent({ stem: '求BC的长' }, a, '4.4'), null);
  }
  assert.equal(equivalent({ stem: '保留一位小数' }, '约4.4', '4.5'), false);
});
test('多解只在括号外按分隔符切分，点内坐标有序', () => {
  for (const sep of ['和', '或', '与', '、', ',', '，', ';', '；']) {
    assert.equal(equivalent({}, '（2，−2）' + sep + '(-2,2)', '(-2,2)和(2,-2)'), true);
    assert.equal(equivalent({}, '3' + sep + '9', '9或3'), true);
  }
  assert.equal(equivalent({}, '(2,-2)', '(-2,2)'), false);
  assert.equal(equivalent({}, '3', '3或9'), false);
  assert.equal(equivalent({}, '(2,-2)', '2,-2'), false);
});
test('圆周率三种写法一致，不能消去系数或分母', () => {
  assert.equal(equivalent({}, '2\\pi', '2π'), true);
  assert.equal(equivalent({}, '2pi', '2π'), true);
  assert.equal(equivalent({}, '2π', '\\frac{\\pi}{2}'), false);
  assert.equal(equivalent({}, '√2/2', '√2'), false);
  assert.notEqual(equivalent({}, 'pilot', 'πlot'), true);
});
test('连等式逐段用精确有理数比较，任何错误都不采用末值', () => {
  assert.equal(equivalent({}, '8/12=2/3', '2/3'), true);
  assert.equal(equivalent({}, 'S=8/12=4/6=2/3', '2/3'), true);
  assert.equal(equivalent({}, '8/12=1/3=2/3', '2/3'), null);
  assert.equal(equivalent({}, '1/0=2/3', '2/3'), null);
  assert.equal(equivalent({}, '1/3=0.3333333333333333', '1/3'), null);
});
test('带单位、变量、文字的剩余歧义交给模型，纯数字不同直接否定', async () => {
  for (const [a, b] of [
    ['4米', '长度为4米'],
    ['x=3', '4'],
    ['答案为4', '4'],
  ])
    assert.equal(equivalent({}, a, b), null);
  assert.equal(equivalent({}, '4.4', '4.5'), false);
  const q = { number: '1', stem: '计算', answer: '4米', original: '4米', verdict: '对' };
  const rec = { questions: [q], pending: [] },
    seen = [];
  await triage(rec, rec, async (rows, mode) => {
    if (mode === 'compare') {
      seen.push(...rows);
      return [{ number: 'second:1', equivalent: true }];
    }
    return [{ number: '1', answer: '长为4米', verification: '独立复算' }];
  });
  assert.deepEqual(seen, [{ number: 'second:1', left: '4米', right: '长为4米' }]);
  assert.deepEqual(rec.pending, []);
});
test('近似值无授权、连等式错误时不允许模型、红笔或三验跳过人工', async () => {
  for (const second of ['≈2', '3=2']) {
    for (const overrides of [{}, { redMark: '√', redAnswer: '2' }]) {
      const { q, reasons, blind } = await disagreement(overrides, second);
      assert.match(reasons, /近似值或连等式/);
      assert.equal(q.basis, undefined);
      assert.deepEqual(blind, []);
    }
  }
});

test('同单位同变量精确比较，不交模型', async () => {
  for (const [a, b] of [
    ['4.4米', '44米'],
    ['x=2', 'x=3'],
    ['BC=4.4m', 'BC=44米'],
  ])
    assert.equal(equivalent({}, a, b), false);
  assert.equal(equivalent({}, '4.40米', '4.4m'), true);
  const q = { number: '1', stem: '长是多少米', answer: '4.4米', original: '4.4米', verdict: '对' },
    modes = [];
  await triage({ questions: [q], pending: [] }, { questions: [q] }, async (rows, mode) => {
    modes.push(mode);
    return [{ number: '1', answer: '44米', verification: '独立计算' }];
  });
  assert.deepEqual(modes, ['solve', 'solve']);
  assert.ok(q.disputed);
});
test('根式系数与解数', () => {
  assert.equal(equivalent({}, '√2', '√2或5√2'), false);
  assert.equal(equivalent({}, '5√2/2或√2', '√2与5×√2/2'), true);
  assert.equal(equivalent({}, '5√2/2', '5√2'), false);
});
test('根式化简和分母有理化保留正负号', () => {
  for (const [a, b] of [
    ['2√3', '√12'],
    ['√2/2', '1/√2'],
    ['\\frac{1}{\\sqrt{2}}', '√2/2'],
    ['-√4', '-2'],
  ])
    assert.equal(equivalent({}, a, b), true);
  for (const [a, b] of [
    ['-√12', '2√3'],
    ['√2/2', '√2'],
    ['1/√0', '0'],
  ])
    assert.notEqual(equivalent({}, a, b), true);
});
test('只在求比时比较分数和比，不能倒置', () => {
  const q = { stem: '求两个三角形的面积比' };
  assert.equal(equivalent(q, '√2:2', '√2/2'), true);
  assert.equal(equivalent(q, '1：2', '1/2'), true);
  assert.equal(equivalent(q, '1:2', '2:1'), false);
  assert.equal(equivalent({ stem: '比赛比分' }, '1:2', '1/2'), false);
});
test('多段不等式换序保留边界', () => {
  assert.equal(equivalent({}, 'x<-1或x>2', 'x>2或x<-1'), true);
  assert.equal(equivalent({}, 'x<-1或x>2', 'x≥2或x<-1'), false);
});

test('desktop service lookup follows late activation, replacement and removal, including attachments', async () => {
  const {apply}=await import('../index.js');
  const adapters={},calls=[];
  let service;
  const dispose=apply({
    credentials:{},provide:(_,s)=>{service=s;return ()=>{}},
    get:name=>{calls.push(name);return adapters[name]},
    tools:{register:()=>()=>{}},webServer:{register:()=>()=>{}},systemPrompt:{section:()=>()=>{}}
  });
  try{
    const solve=service.reviewSolver({provider:'mock',model:'test'});
    const rows=[{number:'1',stem:'计算 3+4'}];
    const options={signal:AbortSignal.timeout(3000),images:new Map([['1',[{inline:'data:image/png;base64,YQ=='}]]])};
    assert.deepEqual(calls,[]);
    for(const version of ['first','next']){
      adapters.attachments={saveImage:async()=>({attachmentId:version})};
      adapters.llm={resolveModelInfo:async()=>({inputModalities:['image']}),prepareCall:async()=>({
        config:{},async *stream({messages}){
          assert.equal(messages[0].content.at(-1).attachment.attachmentId,version);
          yield {type:'text-delta',text:JSON.stringify([{number:'1',answer:'7',verification:version}])};
        }
      })};
      assert.ok(await solve.images(options.signal));
      assert.equal((await solve(rows,'solve',options))[0].verification,version);
      assert.equal(solve.modelWarning(),undefined);
    }
    delete adapters.attachments;
    assert.equal(await solve.images(options.signal),false);
    delete adapters.llm;
    await assert.rejects(solve(rows,'solve',options),/没有可用的模型/);
    assert.match(solve.modelWarning(),/部分题目/);
    const missing=service.reviewSolver({});
    await assert.rejects(missing(rows,'solve',options),/没有可用的模型/);
    assert.equal(missing.modelWarning(),'当前没有可用的模型，本次未自动复核');
  }finally{dispose()}
});

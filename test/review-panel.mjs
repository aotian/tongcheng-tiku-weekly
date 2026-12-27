import {startReport, panelReviews, reportTool} from '../lib/mistake-reports.js';
import {reviewGroups} from '../lib/mistake-triage.js';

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

async function fixture(t, source={}) {
  const root = mkdtempSync(join(tmpdir(), 'weekly-panel-'));
  const reportId = randomUUID();
  mkdirSync(join(root, 'mistakes'));
  const file = join(root, 'mistakes', reportId + '.json');
  const input = {reportId, revision:'test', item:'test'};
  writeFileSync(file, JSON.stringify({revision:'test',pending:['test'],questions:[],exercises:[],...source}));
  const routes = new Map();
  const service = {
    status: async()=>({loggedIn:true,isTeacher:true,session:{}}),
    updater:{localVersion:()=> 'test'}, classes:()=>[], myCourses:()=>[],
    requireTeacher:async()=>({userId:'test'}), paperIntake:{store:{userDir:()=>root},uploadImageRemote:async()=>({url:'https://upload.tongchengweilai.com/question-images/test.png'})},
  };
  const dispose = registerRoutes({webServer:{register(route){
    routes.set(route.path,route);
    return ()=>routes.delete(route.path);
  }}},service);
  const server = createServer(async(req,res)=>{
    const url = new URL(req.url, 'http://' + req.headers.host);
    const route = routes.get(url.pathname);
    if (!route) { res.writeHead(404); res.end(); return; }
    if (route.handler) return route.handler(req,res);
    const result = await route.resource(new Request(url,{headers:req.headers}));
    res.writeHead(result.status,Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  });
  t.after(()=>{
    server.close();server.closeAllConnections();dispose();
    rmSync(root,{recursive:true,force:true});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/tiku-weekly';
  const post = async(headers,path='confirm')=>(await fetch(url+'/api/mistakes/'+path,{
    method:'POST', headers, body:JSON.stringify(input)
  })).status;
  return {origin,url,post,read:()=>JSON.parse(readFileSync(file))};
}

test('desktop and browser fallbacks require the issuing page, host and allowed origin',()=>{
  const {issue,requireReviewPanel:check}=reviewPanelGuard();
  const host='127.0.0.1:5000',origin='http://'+host;
  const key=issue(new Request(origin));
  const headers={host,'x-tiku-review':'panel','x-tiku-panel-key':key};
  const desktop={'x-tiku-panel-origin':'dsh-app://app'};
  const validate=h=>check({method:'POST',headers:{...headers,...h}});
  validate(desktop);
  validate({origin});
  validate({origin,'sec-fetch-site':'same-origin'});
  for (const h of [{},{origin:'null'},{origin:'https://'+host},{origin:origin+ '1'},
    {...desktop,host:'127.0.0.1:5001'},{...desktop,origin:'https://example.org'},
    {...desktop,'x-tiku-panel-origin':'dsh-app://shell'},
    {...desktop,'x-tiku-panel-key':undefined},{...desktop,'x-tiku-panel-key':'bad'},
    {...desktop,'x-tiku-panel-key':issue(new Request(origin,{headers:{'sec-fetch-site':'same-origin'}}))},
    ...['cross-site','same-site','none',''].map(site=>({...desktop,'sec-fetch-site':site}))
  ]) assert.throws(()=>validate(h),{status:403,code:'PANEL_REQUIRED'});
  for(let i=0;i<128;i++)issue(new Request(origin));
  assert.throws(()=>validate(desktop),{status:403});
});

test('protected routes reject invalid proof before review or handwriting; confirmation is panel-only',async t=>{
  const {origin,url,post,read}=await fixture(t);
  const page=await fetch(url);
  assert.match(page.headers.get('cache-control'),/no-store/);
  const getKey=async res=>(await res.text()).match(/'X-Tiku-Panel-Key':"([a-f0-9]{64})"/)?.[1];
  const key=await getKey(page);
  assert.ok(key && key!==await getKey(await fetch(url)));
  const base={origin,'x-tiku-review':'panel','sec-fetch-site':'same-origin'};
  const good={...base,'x-tiku-panel-key':key};
  for (const path of ['confirm','handwriting','one-page']) {
    for (const headers of [base,{...good,'x-tiku-panel-key':'bad'},{...good,'x-tiku-review':''},
      {...good,'sec-fetch-site':'cross-site'},{...good,origin:'https://example.org'}])
      assert.equal(await post(headers,path),403);
  }
  assert.equal(read().reviews,undefined);
  assert.equal(await post(good),200);
  assert.equal(read().reviews.length,1);
  assert.equal(read().audit.length,1);
  assert.deepEqual(createTools({}).map(x=>x.name).filter(x=>x.startsWith('tiku_weekly_mistakes_')).sort(),
    ['tiku_weekly_mistakes_push','tiku_weekly_mistakes_render','tiku_weekly_mistakes_save']);
});

if(process.env.WEEKLY_PANEL_CHROME) test('Chrome clicks the actual panel and records one synthetic confirmation',async t=>{
  const {url,read}=await fixture(t);
  const {chromium}=createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.goto(url);
  await page.locator('#mistakeReview > summary').click();
  const result=page.waitForResponse(r=>r.url().endsWith('/mistakes/confirm'));
  await page.getByText('没问题',{exact:true}).click();
  assert.equal((await result).status(),200);
  assert.equal(read().reviews.length,1);
  assert.equal(read().audit.length,1);
});

if(process.env.WEEKLY_PANEL_CHROME) test('teacher edits, approves and downloads a one-page PNG from Chrome',async t=>{
  const {url,read}=await fixture(t,{subject:'it',grade:'六年级',pending:[],questions:[{
    number:'1',verdict:'错',topic:'循环边界',stem:'从 1 到 5 共几个整数？',steps:['末项减首项再加 1。'],
    location:'遗漏了首项。',studentTip:'别忘记算上首项。',plainReason:'列出每个数再数一次。'
  }]});
  const {chromium}=createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(url);
  await page.locator('#mistakeReview > summary').click();
  const summary=page.getByText('试卷分析一页版',{exact:true});
  await summary.click();
  const submit=page.getByText('老师确认并导出 PNG',{exact:true});
  await submit.waitFor();
  assert.ok(await submit.isDisabled());
  await page.getByText('全部看完，审核通过',{exact:true}).click();
  await page.getByText('已整份审核',{exact:true}).waitFor();
  await summary.click();
  const editor=page.locator('#reviewItems details').filter({hasText:'试卷分析一页版'});
  await editor.getByLabel('教材版本').fill('沪科版');
  assert.equal(await editor.getByLabel('学生姓名',{exact:false}).inputValue(),'');
  await editor.getByLabel('学习观察').fill('计算正确，需检查边界。');
  const before=read();
  const result=page.waitForResponse(r=>r.url().endsWith('/mistakes/one-page'));
  await submit.click();
  assert.equal((await result).status(),200);
  const image=editor.locator('img');
  await image.waitFor();
  assert.equal(await image.evaluate(async img=>{await img.decode();return img.naturalWidth}),2160);
  const download=page.waitForEvent('download');
  await editor.getByText('下载一页版 PNG').click();
  assert.equal((await download).suggestedFilename(),'试卷分析.png');
  assert.deepEqual(read(),before);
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
    [{ name: topic, isLeaf: true }],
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
  const exercises = questions
    .slice(0, 14)
    .flatMap((q) =>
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
  const llm = {
    prepareCall: async () => ({
      config: {},
      async *stream({ messages, system }) {
        const data = JSON.parse(messages[0].content[0].text);
        const cause = system.includes('supported');
        if (!cause) blind.push(...data);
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
  const tool = createTools(service, llm).find((t) => t.name === 'tiku_weekly_mistakes_save');
  const result = await tool.execute(
    { reportId, record },
    { agent: { options: { provider: 'mock', model: 'mock' }, session: { id: 'mock' } } },
  );
  assert.ok(result.ok, JSON.stringify(result));
  assert.deepEqual(
    blind,
    questions.map(({ number, stem }) => ({ number, stem })),
  );
  const read = () => JSON.parse(readFileSync(join(root, 'mistakes', reportId + '.json')));
  return { read, service, reportId, record };
}

test('35 题 14 错：盲算、校区过滤、分组核对和审核门禁', async (t) => {
  const { read, reportId, service } = await simulated(t, true);
  const r = read(),
    groups = reviewGroups(r);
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
    await page.locator('#mistakeReview > summary').click();
    const row = page.locator('#reviewItems>section');
    const approve = row.getByText('全部看完，审核通过', { exact: true });
    await approve.waitFor();
    assert.ok(await approve.isDisabled());
    assert.deepEqual(await row.locator('.tr-list').evaluateAll((ds) => ds.map((d) => d.open)), [true, false]);
    assert.equal(await row.locator('.tr-list:nth-of-type(2) article').count(), 29);
    await row.evaluate(async (el) => Promise.all([...el.querySelectorAll('img')].map((img) => img.decode())));
    if (process.env.REVIEW_SHOT) await row.screenshot({ path: process.env.REVIEW_SHOT });
    for (let i = 0; i < 6; i++) {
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
  assert.equal(read().pending.filter((p) => p.includes('未取得独立验算结果')).length, 35);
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
    await page.locator('#mistakeReview > summary').click();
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

test('选择复核结果后保留两次原始验算，重新修改撤销审核', async t => {
  const { read, reportId, service } = await simulated(t);
  const panel = patch => panelReviews(service, { reportId, revision: read().revision, ...patch });
  for (const g of reviewGroups(read()).filter(g => !g.done)) {
    await panel({ number: g.number, group: g.reasons[0],
      ...(g.number === '2' ? { answer: '21', verification: g.second.verification } : {}) });
  }
  const q = read().questions[1];
  assert.deepEqual([q.first.answer, q.second.answer, q.answer], ['20','21','21']);
  await panel({ approve: true });
  const signed = read();
  assert.equal(signed.audit.at(-1).time, signed.approvedAt);
  assert.equal(signed.audit.at(-1).manual, 6);
  await panel({ edit: 'reopen', number: '10' });
  assert.equal(read().approvedAt, null);
  await assert.rejects(panel({ approve: true }), /逐项/);
  await assert.rejects(reportTool(service, 'render', { reportId, audience: 'parent' }));
});

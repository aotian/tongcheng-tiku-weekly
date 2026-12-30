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
    const requests = [];
    const report = {
      topicChoices: {},
      causeOptions: [],
      modelWarning: '当前没有可用的模型，本次未自动复核',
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
        return route.fulfill({ contentType: 'text/html', body: renderTeacherPage({ panelKey: 'a'.repeat(64) }) });
      requests.push(key);
      if (req.method() !== 'GET' && !(key === 'daily' && req.postDataJSON().action === 'subjects'))
        writes.push(key);
      if (key === 'classes' && mode === 'badClasses') return route.fulfill({ status: 500, json: {} });
      if (key === 'mistakes/reviews' && mode === 'error') return route.fulfill({ status: 500, json: {} });
      const empty = mode === 'empty';
      const data = {
        status: {
          loggedIn: true,
          isTeacher: true,
          session: { userId: 'tester', role: 'teacher', fullName: '演示教师' },
        },
        classes: {
          classes:
            mode === 'many'
              ? Array.from({ length: 12 }, (_, i) => ({ id: 'g' + i, name: '班' + i }))
              : [{ id: 'g', name: '九年级数学 · 周六班', ownedByMe: true, subject: '数学' }],
        },
        'my-courses': { courses: [{ id: 'c', title: '数学复习' }] },
        'class-students': { students: [{ id: 's', full_name: '示例学员' }] },
        topics: { topics: [{ id: 12, name: '图形与面积' }] },
        plans: { plans: [{ id: 'plan', name: '本学期' }] },
        chapters: { chapters: [] },
        'homework-list': {
          rows: [1, 2, 3, 4].map((id) => ({
            id: String(id),
            engine: 2,
            title: '每日练习 ' + id + ' · 相似三角形',
            status: empty ? 'draft' : 'published',
            publish_type: 'targeted',
            due_date: new Date(Date.now() + 86400000).toISOString(),
          })),
        },
        'homework/roster':
          mode === 'roster'
            ? {
                students: ['not_started', 'in_progress', 'submitted', 'graded', 'returned', 'reset'].map(
                  (state, i) => ({
                    name: '示例' + i,
                    student_id: 's' + i,
                    state,
                    submission_status: state === 'not_started' ? 'pending' : state,
                  }),
                ),
              }
            : {
                students: [
                  {
                    student_id: mode==='feedback'?'s1':undefined,
                    submission_status: url.searchParams.get('homeworkId') === '1' ? 'submitted' : null,
                    effective_due_at: new Date(
                      Date.now() + [0, 1, -4, 1, -2][Number(url.searchParams.get('homeworkId'))] * 86400000,
                    ).toISOString(),
                  },
                ],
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
      await page.locator('#todos[data-ready=true]').waitFor();
    };
    await reload();
    assert.equal(await page.locator('.wbRow').count(), 4);
    assert.equal(requests.filter((k) => /delete|reset/.test(k)).length, 0);
    assert.match(await page.innerText('#todos'), /每日练习 4 .*已过截止/s);
    assert.doesNotMatch(await page.innerText('#todos'), /每日练习 [12]/);
    assert.equal(requests.filter((k) => k === 'homework/roster').length, 4);
    assert.equal(await page.locator('#desk .primary:visible').count(), 1);
    await page.click('#btnRefresh');
    await page.waitForFunction(
      () =>
        document.querySelector('#todos').dataset.ready === 'true' &&
        document.querySelectorAll('.wbRow').length === 4,
    );
    await page.waitForFunction(
      () =>
        performance.getEntriesByType('resource').filter((r) => r.name.includes('homework/roster')).length ===
        8,
    );
    assert.equal(requests.filter((k) => /delete|reset/.test(k)).length, 0);
    requests.splice(0, requests.indexOf('status', 1));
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
        if (id === 'report') {
          await page.waitForSelector('#reviewItems article');
          assert.ok(await page.getByText('当前没有可用的模型，本次未自动复核').isVisible());
        }
        if (id === 'today') await page.waitForSelector('#todos[data-ready=true] .wbRow');
        if (id === 'daily') {
          assert.ok(await page.isVisible('#dpStudent'));
          assert.equal(await page.isVisible('#dpSubject'), false);
          assert.match(await page.innerText('#dpSettings'), /沪教版/);
        }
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
              .locator('#hwManagement')
              .evaluate(
                (b) =>
                  getComputedStyle(b).backgroundColor ===
                  getComputedStyle(b.closest('#tools').querySelector('#goCopy')).backgroundColor,
              ),
            true,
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
    assert.equal(requests.filter((k) => k === 'homework/roster').length, 4);
    await page.selectOption('#selClass', 'g');
    assert.equal(await page.inputValue('#paperClass'), 'g');
    await page.click('#rail [data-view=paper]');
    for (const key of ['paperClass', 'paperDue', 'paperStudentQuery'])
      assert.equal(await page.isVisible('#' + key), false);
    assert.equal(await page.locator('#p0 summary:visible').filter({ hasText: '更多设置' }).count(), 1);
    assert.equal(await page.innerText('#btnPaperIngest'), '开始识别');
    await page.click('#paperSettings summary');
    for (const key of ['paperKnowledgeId', 'btnPaperSaveMeta', 'btnPaperReload'])
      assert.ok(await page.isVisible('#' + key));
    await page.check('#paperSend');
    assert.ok(await page.isVisible('#paperDue'));
    await page.click('#rail [data-view=tools]');
    assert.equal(await page.getByText('作业管理', { exact: true }).count(), 1);
    assert.equal(await page.getByText('英语手写识别', { exact: true }).count(), 1);
    await page.click('#goHw');
    assert.equal(await page.locator('#hwRows button:visible').filter({ hasText: '删除' }).count(), 0);
    assert.ok(await page.locator('#hwRows details button').filter({ hasText: '删除' }).count());
    mode = 'roster';
    await page.evaluate(() => workbenchUI.invalidate('/homework/roster'));
    await page.locator('#hwRows button').first().click();
    await page.getByText(/示例5 · 已重置/).waitFor();
    for (const label of ['还没开始', '正在做', '已提交', '已批改', '已退回'])
      assert.ok((await page.innerText('#rosterRows')).includes(label));
    assert.doesNotMatch(await page.innerText('#rosterRows'), /[a-z_]/i);
    assert.equal(await page.locator('#rosterRows .row').first().locator('button').count(), 0);
    assert.equal(await page.locator('#rosterRows details button').count(), 4);
    assert.equal(await page.locator('#rosterRows button:visible').count(), 0);
    await page.locator('#rosterRows summary').first().click();
    assert.equal(await page.locator('#rosterRows button:visible').innerText(), '重置作答');
    mode = 'normal';
    await page.click('#goCopy');
    assert.equal(await page.inputValue('#mode'), 'chain-copy');
    await page.selectOption('#selCourse', 'c');
    await page.selectOption('#mode', 'append-lesson');
    await page.selectOption('#lessonTopicIdChoice', '12');
    assert.equal(await page.inputValue('#lessonTopicId'), '12');
    await page.click('[data-pane=p3]');
    assert.equal(await page.locator('#p3>details[open]').count(), 1);
    await page.click('#taskStateB');
    assert.equal(await page.isVisible('#hwPenalty'), false);
    await page.selectOption('#hwLate', 'allow_penalty');
    assert.ok(await page.isVisible('#hwPenalty'));
    await page.selectOption('#hwPublishType', 'targeted');
    await page.check('.names input');
    assert.equal(await page.inputValue('#hwAssigned'), 's');
    await page.click('#taskStateD');
    await page.selectOption('#taskType', 'exam');
    assert.equal(await page.inputValue('#taskRef'), '');
    mode='feedback';await reload();assert.match(await page.innerText('#todos'),/去写反馈/);
    mode = 'empty';
    await reload();
    assert.match(await page.innerText('#todos'), /今天没有要处理的事/);
    assert.equal(await page.inputValue('#selClass'), 'g');
    mode = 'many';
    requests.length = 0;
    await reload();
    assert.match(await page.innerText('#todos'), /请选择班级查看练习/);
    assert.equal(requests.filter((k) => k === 'homework-list').length, 10);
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

if(process.env.WEEKLY_PANEL_CHROME)test('过期只重载页面凭证并恢复读取，写操作不重试，手动刷新与日期检查',async t=>{
 const {chromium}=createRequire(import.meta.url)(process.env.WEEKLY_PANEL_CHROME);
 const browser=await chromium.launch({channel:'chrome'});t.after(()=>browser.close());
 const p=await browser.newPage();p.setDefaultTimeout(4500);
 let loads=0,fail=false,writes=0,reads=0;
 await p.route('**/*',route=>{
   const req=route.request(),key=new URL(req.url()).pathname.split('/api/')[1];
   if(!key)return fail?route.abort():route.fulfill({contentType:'text/html',body:renderTeacherPage({panelKey:String(++loads).repeat(64)})});
   if(key==='daily' || key==='mistakes/confirm'){
     const a=req.postDataJSON().action;
     if(a==='subjects')return route.fulfill({json:{subject:'数学'}});
     if(a==='suggest')reads++;else writes++;
     if(a!=='suggest'||req.headers()['x-tiku-panel-key']==='1'.repeat(64))return route.fulfill({status:403,json:{code:'PANEL_REQUIRED'}});
     return route.fulfill({json:{selected:[],gaps:[],topics:[],picks:[],existing:[],title:'模拟'}})
   }
   return route.fulfill({json:({status:{loggedIn:true,isTeacher:true,session:{},currentVersion:'0.3.46'},classes:{classes:[{id:'g',name:'数学'}]},'class-students':{students:[{id:'s',full_name:'模拟'}]},'mistakes/reviews':[]})[key]||{courses:[],rows:[],plans:[],lessons:[],tasks:[]}});
 });
 await p.goto('https://desk.invalid/');await p.click('#dailyOpen');await p.selectOption('#selClass','g');
 await p.waitForFunction(()=>document.querySelector('#dpSubject').value==='数学');
 await p.selectOption('#dpStudent','s');await p.fill('#dpCount','6');
 await p.click('#dpSettings');await p.selectOption('#dpEdition','浙教版');
 await p.fill('#dpTime','2000-01-01T10:30');await p.click('#dpSuggest');
 assert.match(await p.innerText('#dpTimeError'),/晚于/);assert.equal(reads,0);
 await p.fill('#dpTime','2099-01-01T10:30');await p.click('#dpSuggest');
 await p.waitForFunction(()=>document.querySelector('#dpControls').hidden);
 assert.equal(reads,2);assert.equal(loads,2);assert.match(await p.innerText('#ctxBar'),/0.3.46/);
 assert.deepEqual(await p.evaluate(()=>['selClass','dpStudent','dpCount','dpSubject','dpEdition'].map(x=>document.getElementById(x).value)),['g','s','6','数学','浙教版']);
 const send=path=>p.evaluate(async path=>{try{await api(path,{method:'POST',headers:reviewHeaders(),body:{action:'publish'}})}catch(e){return e.message}},path);
 assert.match(await send('/daily'),/重新核对/);assert.equal(writes,1);
 fail=true;assert.match(await send('/mistakes/confirm'),/页面打开太久/);assert.equal(writes,2);
 fail=false;await p.click('#panelRecovery button');await p.waitForSelector('#panelRecovery',{state:'detached'});
 await p.click('#btnRefresh');await p.waitForFunction(()=>reviewHeaders()['X-Tiku-Panel-Key'][0]==='5');
 assert.equal(writes,2);
 await p.reload();
 await p.click('#dailyOpen');await p.selectOption('#selClass','g');
 await p.waitForFunction(()=>document.querySelector('#dpSubject').value==='数学');
 await p.selectOption('#dpStudent','s');
 assert.equal(await p.inputValue('#dpLevel'),'中等');
 assert.match(await p.textContent('#dpMore'),/不用哪份卷子的题这里填的卷子，题目不会被选中/);
 const expected=await p.evaluate(()=>{
   const now=Date.now()+3*86400000;
   Date.now=()=>now;
   return new Date(now+32*3600000).toISOString().slice(0,10)+'T20:30';
 });
 await p.click('#dpSuggest');
 assert.equal(await p.inputValue('#dpTime'),expected);
});

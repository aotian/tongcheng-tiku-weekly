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
    requireTeacher:async()=>({userId:'test'}), paperIntake:{store:{userDir:()=>root}},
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
  await page.getByText('确认',{exact:true}).click();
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
  await page.getByText('整份审核通过',{exact:true}).click();
  await page.getByText('已整份审核',{exact:true}).waitFor();
  await summary.click();
  const editor=page.locator('#reviewItems details');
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

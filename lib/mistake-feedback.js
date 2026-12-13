import {units} from './mistake-english-practice.js';
import { englishStudent } from './mistake-english-page.js';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { escapeMarkup } from './mistake-geometry.js';

const logo=Buffer.from(readFileSync(new URL('../assets/courseware-v2/tongcheng-logo-color-no-tm.svg',import.meta.url),'utf8').replace(/\r\n/g,'\n')).toString('base64');
const font=readFileSync(new URL('../assets/courseware-v2/unified-courseware.css',import.meta.url),'utf8').match(/--font-sans:\s*([^;]+);/)[1];
const css='*{box-sizing:border-box}html{background:#F6F2EE;color:#1E2330;font:16px/1.6 '+font+'}body{margin:auto;max-width:390px;padding:12px}header,article,section,details,footer{padding:16px;background:white;border:1px solid #E2D9D0;border-radius:14px;margin-bottom:12px}header{border-top:5px solid #FF790B}header img{width:104px;height:auto;display:block}h1{font-size:26px;margin:8px 0}h2{font-size:19px}h3{font-size:17px}small,footer{color:#555D6E}b.tag{display:inline-block;background:#FFF4E8;border:1px solid #FED7AA;color:#B84E06;padding:2px 8px;border-radius:12px}p,li{white-space:pre-line;overflow-wrap:anywhere}.good,.bad,aside{border-radius:8px;padding:8px}.good{color:#1A7340;background:#E4F3E9}.bad{color:#C2362C;background:#FCEDEB}aside{color:#7A5300;background:#FFF5D6}figure{margin:12px 0}figure img{width:100%;height:auto}figcaption{color:#6E7687}summary,label{cursor:pointer}label{display:block}';
export function feedbackHtml(r,audience,clean){
  const e=s=>escapeMarkup(clean(String(s ?? '')));
  const good=r.questions.filter(q=>q.verdict==='对'),wrong=r.questions.filter(q=>q.verdict==='错');
  const tag=s=>'<b class="tag">'+e(s)+'</b>';
  const section=(title,body)=>'<section><h2>'+title+'</h2>'+body+'</section>';
  const figure=image=>'<figure><img alt="'+e(image.caption || '原题图')+'" src="'+image.inline+'">'+(image.caption?'<figcaption>'+e(image.caption)+'</figcaption>':'')+'</figure>';
  const pictures=key=>(r.media?.[key] || []).map(figure).join('');
  if(r.subject==='english' && audience==='student')return englishStudent(r,{logo,font,clean,pictures});
  let main='';
  if(audience==='student'){
    main=section('做得好',e(r.praise || (good.length?good.map(q=>q.plainTopic).join('、'):'这次我们一起梳理以下题目。')));
    for(const q of wrong){
      main+='<article><h2>第'+e(q.number)+'题　'+tag(q.resolvedTopic || q.topicProposal || q.topic)+'</h2><p>'+e(q.stem)+'</p>'+pictures('original:'+q.number)+'<p class="bad">你的答案　'+e(q.original)+'</p><p class="good">正确答案　'+e(q.answer)+'</p><h3>解题思路</h3><ol>'+q.steps.map(s=>'<li>'+e(s)+'</li>').join('')+'</ol>'+pictures('diagram:'+q.number)+'<aside>'+e(q.studentTip)+'</aside></article>';
    }
    const practice=r.exercises.map((x,i)=>({...x,i}));
    main+=section('举一反三',wrong.map(q=>'<h3>第'+e(q.number)+'题的练习</h3>'+practice.filter(x=>x.forQuestion===q.number).map(x=>'<label><input type="checkbox"> '+(x.i+1)+'. '+e(x.prompt)+'</label>'+pictures('exercise:'+x.i)).join('')).join(''));
    main+='<details><summary>练习答案 · 做完再看</summary><ol>'+practice.map(x=>'<li>'+e(x.answer)+'</li>').join('')+'</ol></details>';
  }else{
    main=section('已经掌握',e([...new Set(good.map(q=>q.plainTopic))].join('、') || '本次暂无确认项'))+
      section('需要加强',wrong.map(q=>'<p>'+e(q.plainTopic)+'。'+e(q.plainReason)+'</p>').join('') || '保持检查习惯。');
    const days=['周三','周五','周末'],n=r.subject==='english'?r.exercises.reduce((n,x)=>n+units(x),0):r.exercises.length;
    main+=section('本周练习安排',days.map((d,i)=>'<p>'+d+' · '+(Math.floor(n/3)+(i<n%3?1:0))+' 题　'+['回看讲评后试做','独立完成并核对','回顾易错步骤'][i]+'</p>').join(''))+section('家长可以这样配合','请孩子挑一道练习，说说自己先做哪一步，再一起核对。');
    if(r.teacherNote)main+=section('老师寄语',e(r.teacherNote));
  }
  const title=audience==='student'?'错题讲评':'家长简报';
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><title>'+title+'</title><style>'+css+'</style><body><header><img alt="童澄" src="data:image/svg+xml;base64,'+logo+'">'+tag(title)+'<h1>'+e(r.title || title)+'</h1><small>'+[r.grade,r.unit,r.week].filter(Boolean).map(e).join(' · ')+'</small><p>已掌握 '+good.length+'　要订正 '+wrong.length+'　配套练习 '+r.exercises.length+'</p></header>'+main+'<footer>'+e(r.teacherName || '任课老师')+' · 审核日期 '+e(r.approvedAt?.slice(0,10))+'</footer></body></html>';
}
const run=promisify(execFile);
export async function parentPng(htmlPath,pngPath){
  const chrome=['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/usr/bin/google-chrome','/usr/bin/chromium',...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Microsoft/Edge/Application/msedge.exe'),join(p,'Google/Chrome/Application/chrome.exe')])].find(existsSync);
  if(!chrome)return {pngStatus:'本机未找到 Chrome 或 Edge，已导出完整 HTML。'};
  const dir=await mkdtemp(join(tmpdir(),'tc-parent-'));
  try{
    const args=['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--hide-scrollbars','--user-data-dir='+dir];
    // Measure a local, trusted document in a separate pass. Never run supplied HTML.
    const {writeFile}=await import('node:fs/promises');
    const measure=join(dir,'measure.html'),capture=join(dir,'capture.html');
    // Chrome clamps its layout viewport to a desktop minimum but clips its
    // screenshot at the requested width. Anchor the card column to the left.
    const fixed=readFileSync(htmlPath,'utf8').replace('</style>', 'body{margin:0;width:390px}</style>');
    await writeFile(capture,fixed);
    const html=fixed.replace("default-src 'none';","default-src 'none'; script-src 'unsafe-inline';").replace('</body>','<script>document.title="height-"+document.body.scrollHeight</script></body>');
    await writeFile(measure,html);
    const {stdout}=await run(chrome,[...args,'--window-size=390,400','--dump-dom',pathToFileURL(measure).href],{timeout:20000,maxBuffer:4e6});
    const h=Number(stdout.match(/<title>height-(\d+)<\/title>/)?.[1]);
    if(!h||h>16000)throw Error();
    await run(chrome,[...args,'--window-size=390,'+(h+20),'--force-device-scale-factor=1','--screenshot='+pngPath,pathToFileURL(capture).href],{timeout:20000});
    if(readFileSync(pngPath).readUInt32BE(20)<h)throw Error();
    return {pngPath};
  }catch{return {pngStatus:'本机浏览器未完成长图导出，已保留完整 HTML。'};}
  finally{await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
}

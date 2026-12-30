import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync, readFileSync} from 'node:fs';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {escapeMarkup as esc} from './mistake-geometry.js';
import {WeeklyError} from './http.js';

const run=promisify(execFile);
const asset=file=>readFileSync(new URL('../assets/courseware-v2/'+file,import.meta.url));
const logo='data:image/svg+xml;base64,'+asset('tongcheng-logo-color-no-tm.svg').toString('base64');
const css=`*{box-sizing:border-box;margin:0}body{width:1080px;height:1665px;position:relative;overflow:hidden;background:radial-gradient(circle at 100% 0,#fdf0cf 0,transparent 32%),radial-gradient(circle at 0 38%,#fdeee0 0,transparent 26%),#FBF7F0;color:#261C14;font:20px/1.6 "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif;padding:62px 64px 0}
.bar{position:absolute;inset:0 0 auto;height:12px;background:linear-gradient(90deg,#FF6A00,#FFC61A)}.ring{position:absolute;right:-110px;top:128px;width:332px;height:332px;border:1.5px solid #f6dcbd;border-radius:50%}
.r{display:flex;justify-content:space-between;align-items:center}.logo{height:76px}.pill{border:1px solid #ead9c4;background:#fffdf8;border-radius:24px;padding:6px 20px;font-size:18px;color:#6f6155}.pill b,.o{color:#F56A00}
.en{color:#F56A00;letter-spacing:4px;font-weight:700;font-size:16px;margin-top:44px}h1,h2,.sf{font-family:"Noto Serif CJK SC","Songti SC","SimSun",serif;font-weight:700}h1{font-size:92px;line-height:1.25}.who{text-align:right}.who .sf{font-size:38px;line-height:1.4}.g{color:#75675a}
.st{display:grid;grid-template-columns:1fr 1fr;border:solid #e4d8c9;border-width:1px 0;margin-top:20px;padding:18px 0}.st>div+div{border-left:1px solid #e4d8c9;padding-left:26px}.st b{display:block;font-size:31px;line-height:1.35}.st small,.st span{font-size:17px;color:#75675a}
.h{display:flex;align-items:center;gap:14px;margin:32px 0 16px}.h i{font-style:normal;width:36px;height:36px;border:1.5px solid #f2a663;border-radius:50%;color:#d95f00;font-size:17px;display:grid;place-items:center}h2{font-size:31px;line-height:1.3}.h span{margin-left:auto;font-size:16px;letter-spacing:1px;color:#85766a}
.tb{border:1px solid #ead9c4;border-radius:16px;overflow:hidden;background:#fffefb}table{width:100%;border-collapse:collapse;font-size:18px}th{background:#F6EADA;text-align:left;color:#5d3c1c;font-size:17px}td,th{padding:9px 14px;border-bottom:1px solid #efe5d8}tr:last-child td{border:0}td:first-child{font-weight:700}.n{color:#a4520a;font-weight:700}.hot td{background:#FEF2E8}.hot td:first-child{box-shadow:inset 5px 0 #F56A00}.t0{color:#2b7a45}.t1{background:#D95700;color:#fff;border-radius:5px;padding:2px 9px;font-size:16px;font-weight:700}.t2{color:#75675a}
.dk{background:radial-gradient(circle at 100% 100%,#6b3510 0,transparent 34%),#261C14;color:#fff;border-radius:18px;padding:26px 28px;display:grid;grid-template-columns:1fr 352px;gap:26px;box-shadow:0 14px 30px #0002}.dk>div+div{border-left:1px solid #5b4d41;padding-left:24px}.y{color:#FFC21A;font-weight:700;font-size:17px;margin-bottom:8px}.dk p{font-size:21px;line-height:1.7}.dk b{color:#FFB01F}
.bt{display:grid;grid-template-columns:1.35fr 1fr;gap:16px;margin-top:20px}.c{border-radius:16px;padding:22px 24px;border:1px solid #ead9c4;background:#fffefb}.c .sf{font-weight:500;font-size:23px;line-height:1.6}.c .sf b{color:#D95700}.or{background:#D95700;color:#fff;border:0}.lb{font-size:17px;font-weight:700;color:#8a4b14;margin-bottom:6px}.or .lb{color:#fff}.or b{display:block;font-size:27px;line-height:1.4}.or p{font-size:18px}
footer{position:absolute;left:64px;right:64px;bottom:26px;border-top:1px solid #e4d8c9;padding-top:16px;font-size:16px;color:#75675a}footer img{height:28px;vertical-align:middle;margin-right:14px}body{overflow:visible}html{overflow:hidden}.ring{pointer-events:none}body>div.r,.st,.dk,.bt,.tb{position:relative}
.who{max-width:47%}.pill{max-width:70%}.st{height:133px}.st b span{font:inherit;color:inherit}.st.single{grid-template-columns:1fr}
main{height:421px}.tb{height:100%}table{table-layout:fixed;height:100%}
th:nth-child(1){width:25%}th:nth-child(2){width:20%}th:last-child{width:10%}
td,th{padding:8px 13px}.dk{height:286px}.dk img{display:block;max-width:100%;max-height:149px;object-fit:contain;margin:8px auto 0;border-radius:9px}
.dk div,.st div,.c{min-width:0}.dk .idea{margin-top:10px}.bt{height:196px}
td,.dk p,.c,.st div,.who{overflow-wrap:anywhere}math{font-size:1.05em}.dk .miss{font-size:19px}
`;
const status=['稳定','先补','后补'];
const line=s=>'<span data-text>'+esc(s)+'</span>';
export function markup(d,diagram){
  const number=d.number;
  const practice=d.feedback, example=practice&&d.rows.find(q=>q.number===number);
  const label=practice?'练习反馈':'试卷分析';
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>${css}${practice?'.tb th{width:auto}.tb th:first-child{width:7%}.tb th:nth-child(2){width:21%}.tb th:nth-child(3){width:25%}.tb th:last-child{width:12%}.tb td,.tb th{padding:7px}.tb td{line-height:1.35}.tb th:nth-child(6){width:8%}':''}</style><body><div class="bar"></div><div class="ring"></div>
<div class="r"><img class="logo" src="${logo}" alt="童澄"><div class="pill">${esc(d.date.replaceAll('-','.'))}　<b>${esc(d.subject)}</b> · ${label}</div></div>
<div class="r"><div><div class="en">LEARNING FEEDBACK</div><h1>${label.slice(0,2)}<span class="o">${label.slice(2)}</span></h1></div>
<div class="who"><div class="sf">${practice?(d.preview?'预览 · 待老师确认':'') :esc([d.name,d.grade].filter(Boolean).join(' · '))}</div><div class="g">${practice?'':esc(d.edition)}</div></div></div>
<div class="st${d.score===''?' single':''}">
${d.score===''?'':`<div><small>本次得分</small><b>${esc(d.score)} 分</b><span>${d.total===''?'':'满分 '+esc(d.total)+' 分'}</span></div>`}
<div><small>本次重点</small><b>${line(d.focus)}</b>${line(d.detail)}</div></div>
<div class="h"><i>01</i><h2>${practice?'逐题反馈与核心方法':'知识地图与方法索引'}</h2><span>KNOWLEDGE &amp; METHOD</span></div>
<main><div class="tb"><table>${practice?`<tr><th>题号</th><th>知识点</th><th>核心方法</th><th>本次答案</th><th>正确答案</th><th>对错</th><th>原卷同类</th></tr>
${d.rows.map(q=>`<tr class="${q.right?'':'hot'}"><td>${esc(q.number)}</td><td>${line(q.name)}</td><td>${line(q.method)}</td><td>${line(q.original||'—')}</td><td>${line(q.answer||'—')}</td><td class="${q.right?'t0':'n'}">${q.right?'对':'错'}</td><td>${esc(q.related.join('、'))}</td></tr>`).join('')}`:`<tr><th>知识板块</th><th>对应题</th><th>核心方法</th><th>情况</th></tr>
${d.rows.map(r=>`<tr class="${r.status==='先补'?'hot':''}"><td>${line(r.topic)}</td><td class="n">${esc(r.numbers.join('、'))}</td><td>${line(r.method)}</td><td><span class="t${status.indexOf(r.status)}">${r.status}</span></td></tr>`).join('')}
`}</table></div></main>
<div class="h"><i>02</i><h2>${practice&&d.allRight?'这次全对':'典型错题复盘'}</h2><span>ERROR REVIEW</span></div>
<div class="dk"><div><div class="y">第 ${esc(number)} 题 · ${line(practice?example.name:d.rows.find(r=>r.numbers.includes(number)).topic)}</div>
<p>${line(d.stem)}</p><p class="idea"><b>正确想法　</b>${line(d.idea)}</p></div>
<div><div class="y">${practice?'作答对照':'本次遗漏'}</div><p class="miss">${practice?'本次答案　'+line(example.original||'—')+'<br>正确答案　'+line(example.answer||'—'):line(d.missed)}</p>${diagram?'<img alt="报告示意图" src="'+esc(diagram)+'">':''}</div></div>
<div class="bt"><div class="c"><div class="lb">学习观察</div><div class="sf">${line(d.observation)}</div></div>
<div class="c or"><div class="lb">下一步训练</div><b>${line(d.training)}</b><p>${line(d.plan)}</p></div></div>
<footer class="r"><span><img src="${logo}" alt="">童澄未来 · ${esc(d.subject)}课程</span><span>TONGCHENG FUTURE · ${esc(d.date.slice(0,4))}</span></footer>
<script>${asset('katex/katex.min.js').toString().replace(/<\/script/gi,'<\\/script')}</script>
<script>(${layout.toString()})();</script></body></html>`;
}

// Runs offline in the same headless browser for the measurement and the PNG.
function layout(){
  const all=s=>Array.from(document.querySelectorAll(s));
  const fail=reason=>{document.body.dataset.result=reason;document.body.replaceChildren()};
  try {
    for(const el of all('[data-text]')){
      const src=el.textContent;
      el.replaceChildren();
      const pattern=/\$\$([\s\S]+?)\$\$|\$([^$]+)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]|(?:\\(?:d?frac|sqrt)(?:\{(?:[^{}]|\{[^{}]*\})*\}){1,2}|[a-zA-Z0-9]+\^(?:\{[^{}]+\}|[\d]))/g;
      let i=0;
      const plain=text=>{
        if(/\\[a-zA-Z]+|\$|\\[()[\]]|\^\{/.test(text))throw Error();
        el.append(text);
      };
      for(const m of src.matchAll(pattern)){
        plain(src.slice(i,m.index));
        const out=document.createElement('span');
        window.katex.render(m[1]||m[2]||m[3]||m[4]||m[0],out,
          {output:'mathml',throwOnError:true,trust:false,strict:'error',maxExpand:200,maxSize:10});
        out.querySelector('annotation')?.remove();
        el.append(out);i=m.index+m[0].length;
      }
      plain(src.slice(i));
    }
  } catch {fail('formula');return}
  window.addEventListener('load',async()=>{
    await document.fonts.ready;
    if(all('img').some(e=>!e.naturalWidth)){fail('image');return}
    const bottom=el=>el.getBoundingClientRect().bottom;
    const over=el=>el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1;
    for(const [section,selector] of Object.entries({header:'.who,.pill,.st,.st>div',map:'.tb,td',review:'.dk,.dk>div',notes:'.bt,.c'})){
      if(all(selector).some(over)){fail(section);return}
    }
    if(bottom(document.querySelector('.bt'))>document.querySelector('footer').getBoundingClientRect().top-12){
      fail('page');return;
    }
    document.body.dataset.result='ok';
  });
}

export async function renderPng(d,diagram){
  const chrome=['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/usr/bin/google-chrome','/usr/bin/chromium',...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Microsoft/Edge/Application/msedge.exe'),join(p,'Google/Chrome/Application/chrome.exe')])].find(existsSync);
  const fail=message=>{throw new WeeklyError(message,{code:'ONE_PAGE_LAYOUT'})};
  if(!chrome)fail('请先安装 Chrome 或 Edge');
  const dir=await mkdtemp(join(tmpdir(),'weekly-page-'));
  try{
    const html=join(dir,'page.html'),png=join(dir,'page.png');
    await writeFile(html,markup(d,diagram),{mode:0o600});
    const args=['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--hide-scrollbars','--user-data-dir='+dir,
      '--window-size=1080,1665','--force-device-scale-factor=2','--virtual-time-budget=1500',pathToFileURL(html).href];
    const {stdout}=await run(chrome,['--dump-dom',...args],{timeout:30000,maxBuffer:24*1024*1024});
    const result=stdout.match(/<body data-result="(\w+)"/)?.[1];
    if(result==='formula')fail('公式无法排版，请检查公式并用 $ 包围完整算式');
    if(result==='image')fail('示意图无法读取，请检查原报告');
    if(result!=='ok')fail(({header:'顶部',map:'知识地图',review:'典型错题',notes:'观察或训练',page:'页面'})[result]?
      '一页放不下，请精简'+({header:'顶部',map:'知识地图',review:'典型错题',notes:'观察或训练',page:'页面'})[result]+'内容':'无法完成一页排版检查');
    await run(chrome,['--screenshot='+png,...args],{timeout:30000});
    const bytes=await readFile(png);
    if(bytes.readUInt32BE(16)!==2160||bytes.readUInt32BE(20)!==3330)fail('图片尺寸异常，请检查浏览器');
    return bytes;
  }finally{await rm(dir,{recursive:true,force:true})}
}

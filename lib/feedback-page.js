// 练习反馈一页版模板.html — 1080 × 1592. Only the stylesheet is static.
const style = `*{box-sizing:border-box;margin:0}body{width:1080px;height:1592px;position:relative;overflow:hidden;background:radial-gradient(circle at 100% 0,#fdf0cf 0,transparent 32%),radial-gradient(circle at 0 38%,#fdeee0 0,transparent 26%),#FBF7F0;color:#261C14;font:20px/1.6 "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif;padding:62px 64px 0}
.bar{position:absolute;inset:0 0 auto;height:12px;background:linear-gradient(90deg,#FF6A00,#FFC61A)}.ring{position:absolute;right:-110px;top:128px;width:332px;height:332px;border:1.5px solid #f6dcbd;border-radius:50%}
.r{display:flex;justify-content:space-between;align-items:center}.logo{height:76px}.pill{border:1px solid #ead9c4;background:#fffdf8;border-radius:24px;padding:6px 20px;font-size:18px;color:#6f6155}.pill b,.o{color:#F56A00}
.en{color:#F56A00;letter-spacing:4px;font-weight:700;font-size:16px;margin-top:44px}h1,h2,.sf{font-family:"Noto Serif CJK SC","Songti SC","SimSun",serif;font-weight:700}h1{font-size:92px;line-height:1.25}.who{text-align:right}.who .sf{font-size:38px;line-height:1.4}.g{color:#75675a}
.st{display:grid;grid-template-columns:1fr 1fr;border:solid #e4d8c9;border-width:1px 0;margin-top:20px;padding:18px 0}.st>div+div{border-left:1px solid #e4d8c9;padding-left:26px}.st b{display:block;font-size:31px;line-height:1.35}.st small,.st span{font-size:17px;color:#75675a}
.h{display:flex;align-items:center;gap:14px;margin:32px 0 16px}.h i{font-style:normal;width:36px;height:36px;border:1.5px solid #f2a663;border-radius:50%;color:#d95f00;font-size:17px;display:grid;place-items:center}h2{font-size:31px;line-height:1.3}.h span{margin-left:auto;font-size:16px;letter-spacing:1px;color:#85766a}
.tb{border:1px solid #ead9c4;border-radius:16px;overflow:hidden;background:#fffefb}table{width:100%;border-collapse:collapse;font-size:18px}th{background:#F6EADA;text-align:left;color:#5d3c1c;font-size:17px}td,th{padding:9px 14px;border-bottom:1px solid #efe5d8}tr:last-child td{border:0}td:first-child{font-weight:700}.n{color:#a4520a;font-weight:700}.hot td{background:#FEF2E8}.hot td:first-child{box-shadow:inset 5px 0 #F56A00}.t0{color:#2b7a45}.t1{background:#D95700;color:#fff;border-radius:5px;padding:2px 9px;font-size:16px;font-weight:700}.t2{color:#75675a}
.dk{background:radial-gradient(circle at 100% 100%,#6b3510 0,transparent 34%),#261C14;color:#fff;border-radius:18px;padding:26px 28px;display:grid;grid-template-columns:1fr 352px;gap:26px;box-shadow:0 14px 30px #0002}.dk>div+div{border-left:1px solid #5b4d41;padding-left:24px}.y{color:#FFC21A;font-weight:700;font-size:17px;margin-bottom:8px}.dk p{font-size:21px;line-height:1.7}.dk b{color:#FFB01F}
.bt{display:grid;grid-template-columns:1.35fr 1fr;gap:16px;margin-top:20px}.c{border-radius:16px;padding:22px 24px;border:1px solid #ead9c4;background:#fffefb}.c .sf{font-weight:500;font-size:23px;line-height:1.6}.c .sf b{color:#D95700}.or{background:#D95700;color:#fff;border:0}.lb{font-size:17px;font-weight:700;color:#8a4b14;margin-bottom:6px}.or .lb{color:#fff}.or b{display:block;font-size:27px;line-height:1.4}.or p{font-size:18px}
footer{position:absolute;left:64px;right:64px;bottom:26px;border-top:1px solid #e4d8c9;padding-top:16px;font-size:16px;color:#75675a}footer img{height:28px;vertical-align:middle;margin-right:14px}
html{overflow:hidden}body{overflow:visible}.ring{pointer-events:none}
.who{max-width:48%}.draft{display:inline-block;color:#9a480b;background:#fff0da;border-radius:20px;padding:1px 12px;font:16px/1.6 sans-serif;margin-right:14px;vertical-align:middle}
.st b span{font:inherit;color:inherit}.tb{overflow:visible}table{table-layout:fixed}th:first-child{width:27%}.linked th:nth-child(2){width:15%}th:last-child{width:13%}
.dk{min-height:329px}.dk>div,.st>div,.c{min-width:0}.dk .aside{font-size:18px;line-height:1.6;margin-bottom:12px}
.dk .method{margin-top:10px}.bt{min-height:172px}.or p{font-size:21px;font-weight:600}td,.dk p,.c,.st div,.who{overflow-wrap:anywhere}
`;
export function practiceMarkup(d,logo,line,script){
 const showPaper=d.rows.some(r=>r.related.length>0);
 const q=d.rows.find(r=>r.number===d.number);
 return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
 <style>${style}</style><body><div class="bar"></div><div class="ring"></div>
 <div class="r"><img class="logo" src="${logo}" alt="童澄"><div class="pill">${line(d.date.replaceAll('-','.'))}　<b>${line(d.subject)}</b> · 每日练习</div></div>
 <div class="r"><div><div class="en">LEARNING FEEDBACK</div><h1>练习<span class="o">反馈</span></h1></div>
 <div class="who"><div class="sf">${d.preview?'<small class="draft">预览 · 待老师确认</small>':''}${line(d.grade)}</div><div class="g">${line(d.title)}</div></div></div>
 <div class="st"><div><small>本次完成</small><b>${d.rows.length} 道题，对了 ${d.correct} 道</b><span>得 ${line(d.score)} 分，满分 ${line(d.total)} 分</span></div>
 <div><small>${d.progress?'本次进步':'本次重点'}</small><b>${line(d.focus)}</b><span>${line(d.detail)}</span></div></div>
 <div class="h"><i>01</i><h2>每道题在练什么</h2><span>PRACTICE</span></div>
 <div class="tb"><table class="${showPaper?'linked':''}"><tr><th>题目</th>${showPaper?'<th>对应试卷</th>':''}<th>核心方法</th><th>情况</th></tr>
 ${d.rows.map(r=>`<tr class="${r.right?'':'hot'}"><td>${line(r.number)}　${line(r.shortName)}</td>${showPaper?`<td class="n">${line(r.related[0]||'')}</td>`:''}<td>${line(r.method)}</td><td>${r.right?'<span class="t0">做对</span>':'<span class="t1">再练</span>'}</td></tr>`).join('')}</table></div>
 <div class="h"><i>02</i><h2>${d.allRight?'这次全对':'这道题再看一眼'}</h2><span>${d.allRight?'REVIEW':'ERROR REVIEW'}</span></div>
 <div class="dk"><div><div class="y">第 ${line(q.number)} 题 · ${line(q.shortName)}</div><p>${line(d.stem)}</p><p class="method">${line(d.idea)}</p></div>
 <div><div class="y">${d.allRight?'复查方法':'错在哪里'}</div><p class="aside">本次作答　${line(d.chosen)}</p>
 ${d.allRight?'':`<p class="aside"><b>正确答案　${line(d.expected)}</b></p>`}<p class="aside">${line(d.contrast)}</p></div></div>
 <div class="bt"><div class="c"><div class="lb">学习观察</div><div class="sf">${line(d.observation)}</div></div>
 <div class="c or"><div class="lb">下一次练习</div><p>${line(d.plan)}</p></div></div>
 <footer class="r"><span><img src="${logo}" alt="">童澄未来 · ${line(d.subject)}课程</span><span>TONGCHENG FUTURE · ${line(d.date.slice(0,4))}</span></footer>${script}</body></html>`;
}

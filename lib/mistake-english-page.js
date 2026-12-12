import {units,owners,gap} from './mistake-english-practice.js';
import { escapeMarkup as esc } from './mistake-geometry.js';
import { signalRanges, diagnosisLine } from './mistake-english.js';

export function annotatedStem(stem,signals){
  const tokens=[];
  for(const word of signals)for(const [start,end] of signalRanges(stem,word))tokens.push({start,end,tag:'mark'});
  for(const m of stem.matchAll(/_{2,}(?:\s*\d+\s*_*)?|\([a-zA-Z -]+\)|[（(][^()（）]*[\u3400-\u9fff][^()（）]*[）)]/gu)){
    tokens.push({start:m.index,end:m.index+m[0].length,tag:/[\u3400-\u9fff]/u.test(m[0])?'small':'u'});
  }
  let html='',at=0;
  for(const {start,end,tag} of tokens.sort((a,b)=>a.start-b.start||b.end-a.end)){
    if(start<at)continue;
    const value=stem.slice(start,end);
    html+=esc(stem.slice(at,start))+'<'+tag+'>'+esc(tag==='u'?value.replace(/_/g,'').trim():value)+'</'+tag+'>';
    at=end;
  }
  return html+esc(stem.slice(at));
}
const style=`
*{box-sizing:border-box}body{margin:0 auto;max-width:390px;background:#f6f2ee;color:#1e2330;line-height:1.55}header{padding:20px;background:#fffaf5;border-bottom:2px solid #ff790b}.brand,.heading,.row{display:flex;align-items:center;gap:8px}.brand{justify-content:space-between}.brand img{width:70px;height:auto}.tag,mark{background:#fff4e8;color:#b84e06}.tag,small,aside,label,.pill{font-size:14px}.tag,.kind,.pill{display:inline-block;border-radius:6px;padding:2px 8px}.brand .tag{border:1px solid #fed7aa;border-radius:20px;font-weight:700}h1{font-size:26px;color:#ff790b;margin:14px 0 0}h2{font-size:18px;margin:0}small,.muted,h3{color:#555d6e}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}.stats div{border-radius:12px;padding:10px}.stats strong{font-size:22px;display:block}.good{background:#e4f3e9;color:#1a7340}.bad{background:#fcedeb;color:#c2362c}main{padding:16px}article,section,details{padding:16px;border:1px solid #e2d9d0;border-radius:14px;background:white;margin-bottom:12px}.habit{background:#fff4e8;border-color:#fed7aa}.habit h2,.group{color:#b84e06}.pill,.kind{background:#f6f2ee;color:#555d6e}.pill{background:white;margin:2px}.heading{justify-content:space-between;margin:18px 0 10px}.stem{font:18px/1.7 Georgia,'Times New Roman',serif}.stem u{display:inline-block;min-width:3em;text-align:center;border-bottom:2px solid #c2362c;text-decoration:none;color:#c2362c}.stem mark{font-weight:bold}.stem small{font-family:inherit}.ans{display:flex;align-items:baseline;gap:10px;border-radius:8px;padding:8px;margin:5px 0}.ans strong,.ans del{color:#1e2330}.ans small{white-space:nowrap;color:inherit}h3{font-size:13px;margin:12px 0 4px}ol{padding-left:24px;margin:4px 0}li{padding-left:3px;margin:4px 0}.compare{border:1px dashed #e2d9d0;border-radius:9px;padding:8px;margin:10px 0}.compare h3{margin:0}aside{background:#fff5d6;color:#7a5300;padding:10px;border-radius:9px;margin-top:10px}label{display:block;margin-top:8px}figure{margin:8px 0}figure img{max-width:100%;height:auto}details{border-style:dashed;background:#fffaf5}footer{text-align:center;color:#6e7687;font-size:13px;margin:18px}article,section{overflow-wrap:anywhere}
`;
const practiceStyle=`
.options{display:flex;flex-wrap:wrap;gap:4px 18px;padding:5px 0 8px;font-size:15px}
.options b,.gap{color:#b84e06}
.box{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1.5px solid #555d6e;border-radius:8px;padding:0 6px 9px;text-align:center;gap:0 6px}
.box span{padding-top:26px;font:17px Georgia,serif}
.passage{white-space:pre-line;font:17px/1.95 Georgia,serif}
.gap{display:inline-block;text-align:center;border-bottom:1px solid #555d6e;min-width:3.2em;font:14px/1.5 sans-serif}
.writes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}
.writes label,.rewrite{border-bottom:1px solid #6e7687;padding-bottom:4px}
.hint{white-space:nowrap}.fill{display:inline-block;width:5em;border-bottom:1px solid #555d6e}
.rewrite{display:block;height:2.3em}
.print-key{display:none}
@page{size:A4;margin:15mm}
@media print{
 body{max-width:none;background:white;print-color-adjust:exact}
 main,header{padding:0}header{padding-bottom:12px;margin-bottom:12px}
 article,section,.print-key{break-inside:avoid}
 .heading{break-after:avoid}
 .box{grid-template-columns:repeat(3,1fr)}
 .box span{padding-top:9mm}
 .writes{grid-template-columns:repeat(3,1fr)}
 .rewrite{height:12mm}
 .fill{width:32mm}
 .options{display:inline-flex;margin-left:8px}
 details{display:none}.print-key{display:block;break-before:page}
}`;
function practiceBlocks(r,e,pictures,topic) {
  let total=0;
  const answers=[];
  const options=values=>'<span class="options">'+values.map((v,i)=>'<span><b>'+('ABCD'[i])+'.</b> '+e(v)+'</span>').join('')+'</span>';
  const groups=[];
  r.exercises.forEach((x,i)=>{
    const start=total+1;
    total+=units(x);
    const heading=owners(x).map(id=>id+' · '+topic(r.questions.find(q=>q.number===id)||x)).join(' / ');
    const check=n=>'<label><input type="checkbox"> '+n+'. ';
    let body='';
    if(x.blanks){
      let n=start;
      body='<p>'+e(x.prompt)+'</p>';
      if(x.wordBox)body+='<small>先给词框逐词标词性，每词限用一次。</small><div class="box">'+x.wordBox.map(w=>'<span>'+e(w)+'</span>').join('')+'</div>';
      body+='<p class="passage">'+e(x.passage).replace(gap,()=>'<span class="gap">'+n+++'</span>')+'</p>';
      if(x.options)body+=x.options.map((opts,j)=>check(start+j)+options(opts)+'</label>').join('');
      else body+='<div class="writes">'+x.blanks.map((_,j)=>check(start+j)+'</label>').join('')+'</div>';
      x.blanks.forEach((b,j)=>answers.push('<li>'+e(b.acceptedAnswers.join(' / '))+
        (x.options?' · '+e(b.acceptedAnswers.map(a=>x.options[j]['ABCD'.indexOf(a)]).join(' / ')):'')+
        (x.wordBox && j===x.blanks.length-1?'<p>词框词性　'+x.wordBox.map((w,k)=>e(w)+'（'+e(x.wordClasses[k])+'）').join('、')+'</p>':'')+'</li>'));
    }else{
      if(x.passage)body+='<p class="passage">'+e(x.passage)+'</p>';
      body+=check(start)+e(x.prompt).replace(/_{3,}(\s*\([a-zA-Z -]+\))?/g,'<span class="hint"><span class="fill"></span>$1</span>')+'</label>';
      if(x.options)body+=options(x.options);
      if(/句型转换|句子改写|翻译/.test(x.questionType))body+='<span class="rewrite"></span>';
      answers.push('<li>'+e(x.acceptedAnswers?.join(' / ')||x.answer)+'</li>');
    }
    if (!groups.length || groups.at(-1).heading!==heading) groups.push({heading,html:''});
    groups.at(-1).html+=body+pictures('exercise:'+i);
  });
  const group=groups.map(g=>'<section><b class="group">对应 '+e(g.heading)+'</b>'+g.html+'</section>').join('');
  const key='<ol>'+answers.join('')+'</ol>';
  return {total,group,key};
}

export function englishStudent(r,{logo,font,clean,pictures}){
  const e=v=>esc(clean(String(v??'')));
  const wrong=r.questions.filter(q=>q.verdict==='错'), good=r.questions.filter(q=>q.verdict==='对');
  const d=r.diagnosis;
  const habit=d?'<section class="habit"><h2>这次最该改的一个习惯</h2><p>'+e(d.advice)+' '+e(diagnosisLine(d))+'</p>'+d.tags.map(t=>'<span class="pill">'+e(t)+'</span>').join('')+'</section>':'';
  const topic=q=>q.resolvedTopic||q.topicProposal||q.topic;
  const cards=wrong.map(q=>'<article><div class="row"><b>'+e(q.number)+'</b>'+(q.questionType?'<span class="kind">'+e(q.questionType)+'</span>':'')+'<span class="tag">'+e(topic(q))+'</span></div><p class="stem">'+annotatedStem(clean(q.stem),q.signals)+'</p>'+pictures('original:'+q.number)+'<div class="ans bad"><small>你的答案</small><del>'+e(q.original)+'</del></div><div class="ans good"><small>正确答案</small><strong>'+e(q.answer)+'</strong></div><h3>怎么想</h3><ol>'+q.steps.map(s=>'<li>'+e(s)+'</li>').join('')+'</ol>'+(q.compare?'<div class="compare"><h3>别弄混</h3>'+e(q.compare)+'</div>':'')+'<aside><b>提醒：</b>'+e(q.studentTip)+'</aside></article>').join('');
  const {total,group,key}=practiceBlocks(r,e,pictures,topic);
  const stats=[[good.length,'已掌握','good'],[wrong.length,'要订正','bad'],[total,'配套练习','tag']];
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><title>英语 · 错题讲评</title><style>html{font-family:'+font+'}' +style+practiceStyle+'</style><body><header><div class="brand"><img alt="童澄" src="data:image/svg+xml;base64,'+logo+'"><span class="tag">英语 · 错题讲评</span></div><h1>'+e(r.title||'英语讲评来啦')+'</h1><small>'+[r.grade,r.unit,r.week].filter(Boolean).map(e).join(' · ')+'</small><div class="stats">'+stats.map(([n,t,c])=>'<div class="'+c+'"><strong>'+n+'</strong>'+t+'</div>').join('')+'</div></header><main><section><b>✓　做得好：</b>'+e(r.praise||good.map(q=>q.plainTopic).join('、')||'一起回顾本次练习。')+'</section>'+habit+'<div class="heading"><h2>一起来看看错题</h2><small><mark>橙底</mark> 是信号词</small></div>'+cards+'<div class="heading"><h2>举一反三 · '+total+' 题</h2></div>' +group+'<details><summary>练习答案（做完再看）</summary>'+key+'</details><div class="print-key"><h2>练习答案（做完再看）</h2>'+key+'</div><footer>童澄未来 · '+e(r.teacherName||'任课老师')+'已审核 · '+e(r.approvedAt?.slice(0,10))+'</footer></main></body></html>';
}

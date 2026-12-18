import {WeeklyError} from './http.js';
import {readFileSync, statSync} from 'node:fs';
import {basename} from 'node:path';
import {createHash} from 'node:crypto';

function reject(message,code='BAD_PRACTICE_SET'){
  throw new WeeklyError(message,{code,status:400});
}
const text=value=>typeof value==='string'&&value.trim();
export function practiceSlide(exercises,index){
  if(!Array.isArray(exercises)||exercises.length!==5) reject('每个例题后须配 5 道练习题');
  const seen=new Set();
  const problems=exercises.map((q,i)=>{
    if(q?.needsReview===true)reject('请老师逐题核实 PDF 摘录结果后将 needsReview 设为 false');
    if(!text(q?.stem)||!text(q.answer)||!Array.isArray(q.steps)||!q.steps.length||!q.steps.every(text))
      reject('练习 '+(i+1)+' 缺少题干、答案或分步解法');
    if(q.difficulty!==i+1)reject('请按 1 至 5 星依次安排练习，每级 1 题');
    if(!Number.isSafeInteger(q.sourcePage)||q.sourcePage<1||!['string','number'].includes(typeof q.originalNo)||!/^([A-Za-z0-9一二三四五六七八九十().（）-]{1,24})$/.test(String(q.originalNo??'')))
      reject('请核实每题来源页码和原题号');
    const key=q.sourcePage+':'+q.originalNo;
    if(seen.has(key)||seen.has(q.stem.trim()))reject('同组练习有重复题目');
    seen.add(key);seen.add(q.stem.trim());
    if(/<img\b|data:image|(?:参考答案|正确答案|解析|解答|答案)\s*[:：]|【(?:答案|解析)】/.test(q.stem))reject('请从题干中移除答案和解析');
    return {stem:q.stem.trim(),difficulty:q.difficulty,sourcePage:q.sourcePage,originalNo:String(q.originalNo),
      answer:q.answer.trim(),steps:q.steps.map(s=>s.trim())};
  });
  return {id:'practice-set-'+index,type:'practice-set',stage:'study',audience:'both',title:'例题 '+index+' · 分层练习',
    seg:'练习题',tag:'一题五练',problems};
}

// Whitelist only the visible fields, including inside the embedded course JSON.
export function publicPractice(slide){
  return {...slide,problems:slide.problems.map(({stem,difficulty,sourcePage,originalNo})=>({stem,difficulty,sourcePage,originalNo}))};
}

export function renderPractice(slide,teacher) {
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return '<section class="practice-set"><h2>'+esc(slide.title)+'</h2>'+slide.problems.map((q,i)=>
    '<article><header><b>练习 '+(i+1)+'</b><span aria-label="'+q.difficulty+'星">'+
    '★'.repeat(q.difficulty)+'☆'.repeat(5-q.difficulty)+'</span><small>第 '+q.sourcePage+' 页 · 第 '+esc(q.originalNo)+' 题</small></header>'+
    '<p>'+esc(q.stem)+'</p>'+(teacher?'<details><summary>答案与步骤</summary><ol>'+q.steps.map(s=>'<li>'+esc(s)+'</li>').join('')+
    '</ol><b>答案　'+esc(q.answer)+'</b></details>':'<div class="practice-line"></div>')+'</article>').join('')+'</section>';
}

export const practiceCss=`
.practice-set{max-width:960px;margin:auto;display:grid;gap:14px;padding:4px 0 24px}
.practice-set h2{margin:0;font-size:24px}
.practice-set article{border:1px solid var(--tc-orange-line);background:white;color:#1e2330;border-radius:14px;padding:15px 20px;break-inside:avoid;overflow-wrap:anywhere}
.practice-set header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:16px}
.practice-set header span,.practice-set summary{color:var(--tc-orange-ink);font-weight:700}
.practice-set small{margin-left:auto;color:var(--tc-muted)}
.practice-set p,.practice-set li{white-space:pre-wrap;line-height:1.65;margin:9px 0}
.practice-set summary{cursor:pointer;font-size:15px}
.practice-set details[open]{background:#fff4e8;padding:12px;border-radius:10px}
.practice-set ol{padding-left:24px}
.practice-line{border-bottom:1px dashed #d2c8be;height:24px}
`;

// Uses the same teacher PDF and vision endpoints without a job_id, draft or commit.
export async function extractPractice(service,{files,confirm=false,cleanOriginal,previewKey}={}){
  if(cleanOriginal!==true||!Array.isArray(files)||!files.length||files.length>8||typeof confirm!=='boolean')
    reject('只接受 1–8 份无学生作答或个人信息的原卷 PDF','CLEAN_PDF_REQUIRED');
  const {host,token,userId}=await service.requireTeacher();
  const hash=createHash('sha256').update(userId);
  let size=0;
  const docs=files.map(({localPath,pages})=>{
    if(typeof localPath!=='string'||!/\.pdf$/i.test(localPath))reject('请提供本机 PDF 路径');
    const stat=statSync(localPath,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.size>20*1024*1024||(size+=stat.size)>40*1024*1024)
      reject('请核对 PDF 路径，单份不超过 20 MB，总计不超过 40 MB');
    if(pages!==undefined&&(!Array.isArray(pages)||!pages.length||!pages.every(p=>Number.isSafeInteger(p)&&p>0)))
      reject('页码应为从 1 开始的整数数组');
    const bytes=readFileSync(localPath);
    if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))reject('文件不是有效 PDF');
    const fileName=basename(localPath);
    hash.update(JSON.stringify([fileName,pages,bytes.length])).update(bytes);
    return {fileName,bytes,mimeType:'application/pdf',pages};
  });
  const key=hash.digest('hex');
  if(!confirm)return {previewKey:key,files:docs.map(({fileName,pages})=>({fileName,pages:pages||'全部'})),
    risk:'将整份空白 PDF 交给童澄服务解析并存储页图，只摘录选中页；不入库、不发布。'};
  if(previewKey!==key)reject('请核对文件和页码后重新预演','PREVIEW_REQUIRED');
  const candidates=[],warnings=[];
  for(const doc of docs){
    const raw=await service.paperIntake.parseDocumentRemote(host,token,doc);
    const data=raw?.data??raw;
    warnings.push(...(data.warnings||[]));
    const texts=String(data.originalContent||'').split('\f');
    const images=data.images||[];
    const pages=doc.pages||Array.from({length:Math.max(images.length,texts.length)},(_,i)=>i+1);
    for(const page of new Set(pages)){
      const image=images.find(img=>img.page===page)?.url;
      const content=texts[page-1]?.trim();
      if(!image&&!content){warnings.push(doc.fileName+' 第 '+page+' 页未取到内容');continue}
      const result=await service.paperIntake.parseImportQuestionsRemote(host,token,{
        source_type:'pdf',title:doc.fileName+' 第 '+page+' 页',image_urls:image?[image]:[],
        content:'仅摘录本页，保留题号在题干开头，答案和解法放入独立字段，不要将整页图片或网址放入题干。\n'+(image?'以本页图为准。':content),
      });
      for(const q of (result.data??result).questions||[]){
        const stem=String(q.content||'').replace(/<img[^>]*>/gi,'[配图待核对]').replace(/(?:https?:\/\/|data:image)[^\s]+/gi,'[配图待核对]').trim();
        const no=q.originalNo??q.original_no??stem.match(/^(?:第\s*)?(\d+)\s*[题.、．)）]/)?.[1];
        const options=(q.options||[]).map((v,i)=>typeof v==='string'?v:(v.key||String.fromCharCode(65+i))+'. '+(v.text||v.content||''));
        candidates.push({source:doc.fileName,sourcePage:page,originalNo:no??null,stem:[stem,...options].join('\n'),
          answer:q.correct_option||'',steps:q.analysis?[q.analysis]:[],difficulty:q.difficulty,needsReview:true});
        if(!no)warnings.push(doc.fileName+' 第 '+page+' 页有题号待核实');
      }
    }
  }
  return {candidates,warnings,requiresTeacherReview:true};
}

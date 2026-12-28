import { readFileSync, existsSync } from 'node:fs';
import { uploadLocalBytes } from './paper-bank.js';
import { join } from 'node:path';
import { initWasm, Resvg } from '../assets/mistakes/resvg/index.mjs';
import { drawFigure } from './mistake-geometry.js';
import { WeeklyError } from './http.js';
let ready;
const fail=message=>{throw new WeeklyError(message,{code:'REVIEW_IMAGE_INVALID'});};
export function permanentUrl(value){
  const u=new URL(value);
  if(u.protocol!=='https:' || u.port || u.username || u.password || u.search || u.hash || /[%?#\\]/.test(value) || !( (['upload.tongchengweilai.com','videos.hellotaiji.com'].includes(u.hostname) && /^\/(?:r2-migrated\/)?question-images\/[\w.-]+$/.test(u.pathname)) || (['teach.tongchengweilai.com','learn.tongchengweilai.com','tiku.tongchengweilai.com'].includes(u.hostname) && /^\/files\/[\w-]+\/[\w./-]+$/.test(u.pathname)) ) || !/\.(png|jpe?g|webp)$/i.test(u.pathname))fail('图片必须是童澄存储永久 HTTPS 路径；签名地址不可写回');
  return u.href;
}
export function pngBytes(inline){
  if(typeof inline!=='string'||inline.length>14e6 || !/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(inline))fail('请选择 PNG 裁剪结果');
  const b=Buffer.from(inline.slice(22),'base64');
  if(!b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) || b.length<33)fail('PNG 格式错误');
  return b;
}
export async function diagram(f,stem){
  const svg=drawFigure(f,stem);
  ready ??=initWasm(readFileSync(new URL('../assets/mistakes/resvg/index_bg.wasm',import.meta.url)));
  await ready;
  const path=['/System/Library/Fonts/Supplemental/Arial.ttf',join(process.env.SystemRoot || 'C:/Windows','Fonts/arial.ttf'),'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find(existsSync);
  const tree=new Resvg(svg,{background:'white',font:{fontBuffers:path?[readFileSync(path)]:[],defaultFontFamily:path?.includes('DejaVu')?'DejaVu Sans':'Arial'}});
  try{const raster=tree.render();try{return {role:'diagram',caption:f.caption || '',inline:'data:image/png;base64,'+Buffer.from(raster.asPng()).toString('base64')};}finally{raster.free();}}finally{tree.free();}
}
export async function uploadReviewImage(service,ctx,image){
  const bytes=pngBytes(image.inline);
  const result=await uploadLocalBytes(service.paperIntake,ctx,'review.png','image/png',bytes);
  return {...image,url:permanentUrl(result.url ?? result.data?.url)};
}
export async function bankImages(service,exercises){
  const requested=[...new Set(exercises.map(e=>e.questionId).filter(Boolean))];
  if(!requested.length)return {};
  const {questions}=await service.paperBankTool('bank_get',{questionIds:requested});
  const media={};
  for(const [i,e] of exercises.entries()){
    if(!e.questionId)continue;
    const q=questions.find(q=>q.id===e.questionId);
    if(!q)fail('题库练习已不可见');
    for(const img of q.images || []){
      (media['exercise:'+i] ||= []).push(await readBankImage(img));
    }
  }
  return media;
}

export async function readBankImage(img){
      const url=permanentUrl(img.url || img.src || img);
      const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
      const type=res.headers.get('content-type')?.split(';')[0];
      if(!res.ok || !['image/png','image/jpeg','image/webp'].includes(type))fail('题库配图无法读取');
      const chunks=[];let n=0;
      for await(const chunk of res.body){n+=chunk.length;if(n>10e6)fail('题库配图过大');chunks.push(chunk);}
      return {inline:'data:'+type+';base64,'+Buffer.concat(chunks).toString('base64'),caption:'题库配图'};
}

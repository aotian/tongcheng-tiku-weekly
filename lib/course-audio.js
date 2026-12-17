// Local-only synthesis. Send text on stdin, never in the shell or to remote TTS.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

function run(program,args,cwd,input='') {
  return new Promise((resolve,reject)=>{
    const proc=execFile(program,args,{cwd,windowsHide:true,timeout:60000,maxBuffer:262144},
      err=>err ? reject(new Error('生成 MP3 失败，请核实英文语音及 ffmpeg 安装（'+program+'）')) : resolve());
    proc.stdin.on('error',()=>{});
    proc.stdin.end(input);
  });
}
const sapi = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName System.Speech',
  '$s=New-Object System.Speech.Synthesis.SpeechSynthesizer',
  "$v=$s.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*'} | Select-Object -First 1",
  "if (!$v) { throw 'English voice required' }",
  '$s.SelectVoice($v.VoiceInfo.Name)',
  "$s.SetOutputToWaveFile((Join-Path (Get-Location) 'raw.wav'))",
  '$s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadToEnd())))',
  '$s.Dispose()'
].join(';');
async function synth(text,lang) {
  const dir=await mkdtemp(join(tmpdir(),'weekly-speech-'));
  try {
    let source='raw.wav',ffmpeg='ffmpeg';
    if(process.platform==='darwin') {
      source='raw.aiff';
      await run('/usr/bin/say',['-v',lang==='en-US'?'Samantha':'Daniel','-r','143','-o',source,'-f','-'],dir,text);
      for(const path of ['/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg']){
        try {await access(path); ffmpeg=path; break;} catch {}
      }
    } else if(process.platform==='win32') {
      await run('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(sapi.replace("-like 'en-*'","-eq '"+lang+"'"),'utf16le').toString('base64')],dir,Buffer.from(text).toString('base64'));
    } else {
      await run('espeak',['-v',lang.toLowerCase(),'-s','143','-w',source,'--stdin'],dir,text);
    }
    const output=['-ar','22050','-ac','1','-b:a','32k','-map_metadata','-1'];
    await run(ffmpeg,['-v','error','-i',source,...output,'normal.mp3','-af','atempo=0.8',...output,'slow.mp3'],dir);
    const [normal,slow]=await Promise.all(['normal','slow'].map(async rate=>{
      const audio=await readFile(join(dir,rate+'.mp3'));
      if(audio.length<500)throw new Error('朗读文件为空');
      return 'data:audio/mpeg;base64,'+audio.toString('base64');
    }));
    return {normal,slow};
  } finally { await rm(dir,{force:true,recursive:true}); }
}
const plain=text=>String(text||'').replace(/<[^>]*>/g,' ').replace(/&(?:quot|amp|lt|gt|#39|#x27);/g,s=>({
  '&quot;':'"','&amp;':'&','&lt;':'<','&gt;':'>','&#39;':"'",'&#x27;':"'"
}[s])).replace(/\s+/g,' ').trim();
export function rows(s){
  return ({'word-cards':s.words, sentences:s.sentences,'nce-recite':s.lines,
    'text-listen':s.paragraphs,'close-reading':s.items})[s.type] || [];
}
export const speechLanguages=['en-US','en-GB'];
export const languageLabel=lang=>lang==='en-GB'?'英式':'美式';
export async function prepareAudio(course, make=synth) {
  const lang=course.speechLanguage || speechLanguages[0];
  if(!speechLanguages.includes(lang))throw new Error('请选择 en-US 或 en-GB 英语音色');
  course.speechLanguage=lang;
  const sources=new Map();
  function track(row,raw) {
    const text=plain(raw);
    if(!/[a-z0-9]/i.test(text) || text.length>8000) throw new Error('朗读原文缺失或过长，请按段核实');
    const key=createHash('sha256').update(lang+'|'+text).digest('hex');
    row.clip=key;
    delete row.audioUrl;
    delete row.audio;
    sources.set(key,text);
  }
  for(const s of course.slides) {
    for(const r of rows(s)) track(r,r.en || r.full);
    if(s.type==='text-listen')track(s,rows(s).map(r=>r.en).join(' '));
    if(s.type==='quick-check' && s.listeningText) track(s,s.listeningText);
  }
  course.clips={};
  // Serial execution bounds peak memory, including temporary uncompressed audio.
  for(const [k,t] of sources) course.clips[k]=await make(t,lang);
  return sources.size;
}

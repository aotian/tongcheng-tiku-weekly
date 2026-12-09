import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { WeeklyService } from '../lib/service.js';
import { PaperIntakeService, PaperIntakeStore } from '../lib/paper-intake.js';
import { createTools } from '../lib/tools.js';
import { startPanel } from './panel.mjs';

const title='童澄教学助手';
let grant;
const credentials={
  readRecord:async()=>grant,
  modifyRecord:async(_,update)=>{grant=await update(grant);},
  deleteRecord:async()=>{grant=undefined;}
};
const rootDir=join(process.env.LOCALAPPDATA || join(homedir(),'Library','Application Support'),'Tongcheng','WorkBuddy','drafts');
const service=new WeeklyService({credentials,paperIntake:new PaperIntakeService({store:new PaperIntakeStore({rootDir})})});
const allowed=new Set(['tiku_weekly_classes','tiku_weekly_mistakes','tiku_weekly_knowledge_nodes','tiku_weekly_mistakes_save','tiku_weekly_mistakes_render']);
const tools=createTools(service).filter(tool=>allowed.has(tool.name));
const panel=await startPanel(service);
tools.unshift({name:'tongcheng_panel',description:'打开童澄教学助手教师登录及审核面板。只有老师在浏览器内输入凭据、选择知识点和审核。',parameters:{type:'object',properties:{},additionalProperties:false},
  async execute(){
    const program=process.platform==='win32'?'rundll32.exe':'open';
    const args=process.platform==='win32'?['url.dll,FileProtocolHandler',panel.entry()]:[panel.entry()];
    await new Promise((resolve,reject)=>{const child=spawn(program,args,{stdio:'ignore',detached:true});child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});});
    return {ok:true,message:'已请求打开本机浏览器。由老师在面板登录或审核。'};
  }});
const instructions='童澄教学助手，由童澄提供。分析作业照片前先调用 tiku_weekly_mistakes 匹配学生并读取规则；缺少班级先查 classes。用同一 reportId 检索、分析并保存。保存后打开 tongcheng_panel 等老师审核。不要在对话里索取密码或代替老师确认。';
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
for await(const line of lines){
  let req;
  const send=(payload)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:req?.id ?? null,...payload})+'\n');
  try{
    try{req=JSON.parse(line);}catch{send({error:{code:-32700,message:'Invalid JSON'}});continue;}
    if(req?.jsonrpc!=='2.0' || typeof req.method!=='string'){send({error:{code:-32600,message:'Invalid request'}});continue;}
    if(req.id===undefined)continue;
    let result;
    if(req.method==='initialize')result={protocolVersion:versions.includes(req.params?.protocolVersion)?req.params.protocolVersion:versions[0],capabilities:{tools:{}},serverInfo:{name:'tongcheng-teaching',title,version:'0.3.31'},instructions};
    else if(req.method==='ping')result={};
    else if(req.method==='tools/list') result={tools:tools.map(t=>({name:t.name,description:t.description,inputSchema:t.parameters}))};
    else if(req.method==='tools/call'){
      const tool=tools.find(t=>t.name===req.params?.name);
      if(!tool){send({error:{code:-32602,message:'未知工具'}});continue;}
      try{const value=await tool.execute(req.params.arguments ?? {});result={content:[{type:'text',text:JSON.stringify(value)}],isError:value.ok===false};}
      catch(e){result={content:[{type:'text',text:e.message}],isError:true};}
    }else{send({error:{code:-32601,message:'Method not found'}});continue;}
    send({result});
  }catch{send({error:{code:-32603,message:'请求处理失败'}});}
}
await panel.close();

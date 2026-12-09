import {copyFileSync,readdirSync,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
const windows=process.platform==='win32';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base=join(windows?process.env.LOCALAPPDATA:join(homedir(),'Library','Application Support'),'Tongcheng','WorkBuddy');
mkdirSync(base,{recursive:true});
const target=join(base,'app-0.3.31');
const key='tongcheng-teaching';
const command=windows?join(target,'runtime','node.exe'):process.execPath;
const entry={command,args:[join(target,'workbuddy','host.mjs')],disabled:false};
const config=join(homedir(),'.workbuddy','mcp.json');
mkdirSync(dirname(config),{recursive:true});
const original=existsSync(config)?readFileSync(config,'utf8'):null;
const data=original===null?{}:JSON.parse(original.replace(/^\uFEFF/,''));
const object=x=>x!==null && typeof x==='object' && !Array.isArray(x);
if(!object(data) || ('mcpServers' in data && !object(data.mcpServers)))throw Error('现有 MCP 配置格式异常，请通过自定义连接器手动添加。');
data.mcpServers??={};
const prior=data.mcpServers[key];
if(prior && prior.args?.[0]!==entry.args[0])throw Error('已存在不同路径的同名连接器，请在 WorkBuddy 检查后重试。');
function copyDirectory(source,destination){
  mkdirSync(destination,{recursive:true});
  for(const entry of readdirSync(source,{withFileTypes:true})){
    const from=join(source,entry.name),to=join(destination,entry.name);
    if(entry.isDirectory())copyDirectory(from,to);
    else if(entry.isFile())copyFileSync(from,to);
    else throw Error('安装包包含不支持的文件类型');
  }
}
if(!existsSync(target)){
  const temp=mkdtempSync(join(base,'stage-'));
  try{
    for(const name of ['workbuddy','lib','assets',...(windows?['runtime']:[])])copyDirectory(join(root,name),join(temp,name));
    copyFileSync(join(root,'package.json'),join(temp,'package.json'));
    if(windows && !existsSync(join(temp,'runtime','node.exe'))) throw Error('安装目录缺少运行时：'+JSON.stringify(readdirSync(temp)));
    renameSync(temp,target);
  }finally{rmSync(temp,{force:true,recursive:true});}
}
if(!existsSync(command) || !existsSync(entry.args[0])) throw Error('安装未完成：'+JSON.stringify(readdirSync(target)));
data.mcpServers[key]=entry;
const now=existsSync(config)?readFileSync(config,'utf8'):null;
if(now!==original)throw Error('WorkBuddy 配置刚刚更新，请重新运行安装程序。');
const tmp=config+'.'+randomUUID();
writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});
renameSync(tmp,config);
console.log('童澄教学助手已安装。请启动 WorkBuddy，进入连接器确认 tongcheng-teaching 已启用。');

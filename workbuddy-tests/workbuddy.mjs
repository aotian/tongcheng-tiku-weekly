import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,mkdir,stat,readdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
test('installed MCP: teacher login, search, save, review and render', {timeout:30000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'童澄 WB '));
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  const env={...process.env,HOME:tmp,USERPROFILE:tmp,LOCALAPPDATA:tmp,PANEL_CAPTURE:join(tmp,'panel.txt')};
  await mkdir(join(tmp,'.workbuddy'));
  await writeFile(join(tmp,'.workbuddy','mcp.json'),JSON.stringify({mcpServers:{existing:{disabled:true}}}));
  const install=()=>execFileSync(process.execPath,[join(root,'workbuddy','install.mjs')],{env});
  install();install();
  const config=JSON.parse(await readFile(join(tmp,'.workbuddy','mcp.json')));
  assert.equal(config.mcpServers.existing.disabled,true);
  const {command,args}=config.mcpServers['tongcheng-teaching'];
  if(process.platform==='win32'){
    console.log('Installed runtime entries',await readdir(join(args[0],'..','..','runtime')));
    assert.ok((await stat(command)).size>1000000);
    assert.match(execFileSync(command,['--version'],{env,encoding:'utf8'}),/^v22/);
  }
  const child=spawn(command,['--import',new URL('workbuddy-fixture.mjs',import.meta.url).href,...args],{env,stdio:['pipe','pipe','inherit']});
  t.after(()=>child.kill());
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let id=0;
  async function rpc(method,params){child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n');const {value}=await lines.next();const r=JSON.parse(value);assert.equal(r.id,id);return r.result;}
  async function tool(name,args={}){const reply=await rpc('tools/call',{name,arguments:args});return JSON.parse(reply.content[0].text);}
  assert.equal((await rpc('initialize',{protocolVersion:'2024-11-05'})).serverInfo.title,'童澄教学助手');
  assert.equal((await rpc('tools/list')).tools.length,6);
  assert.equal((await tool('tiku_weekly_classes')).ok,false);
  await tool('tongcheng_panel');
  const entry=await readFile(env.PANEL_CAPTURE,'utf8'),origin=new URL(entry).origin;
  const response=await fetch(entry,{redirect:'manual'});assert.equal(response.status,303);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(origin+'/reviews')).status,403);
  async function http(path,data){
    const r=await fetch(origin+path,{method:data?'POST':'GET',headers:{cookie,origin,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
    assert.equal(r.status,200);return r.json();
  }
  await http('/login',{account:'fixture',password:'fixture'});
  assert.equal((await http('/status')).loggedIn,true);
  assert.equal((await tool('tiku_weekly_classes')).classes.length,1);
  const {reportId,guide}=await tool('tiku_weekly_mistakes',{classId:'c',studentId:'s'});
  assert.match(guide,/topicStatus/);
  const k=await tool('tiku_weekly_knowledge_nodes',{reportId,keyword:'面积'});assert.equal(k.nodes[0].name,'面积转化');
  const q={number:'1',verdict:'错',original:'12',correction:'无订正',answer:'6',verification:'三角形底4乘高3除以2等于6。',plainTopic:'求三角形大小',topicStatus:'parent',topic:'平面图形',topicProposal:'三角形面积',causes:['计算错误'],steps:['底乘高后除以2'],location:'忘了除以2',studentTip:'最后检查一下公式吧。'};
  q.topicStatus='unmatched';delete q.topic;
  await tool('tiku_weekly_knowledge_nodes',{reportId,keyword:'分割'});
  const record={questions:[q],exercises:['三角形底8高3，求它的面积。','三角形底4高5，求它的面积。'].map((prompt,i)=>({forQuestion:'1',topic:q.topicProposal,prompt,answer:i?'10':'12',source:'自拟'})),pending:[]};
  assert.equal((await tool('tiku_weekly_mistakes_save',{reportId,record})).pendingCount,1);
  assert.equal((await tool('tiku_weekly_mistakes_render',{reportId,audience:'student'})).ok,false);
  let [r]=await http('/reviews');const [item]=r.pending;
  [r]=await http('/confirm',{reportId,revision:r.revision,item,choice:'面积转化'});
  [r]=await http('/confirm',{reportId,revision:r.revision,item});
  await http('/confirm',{reportId,revision:r.revision,approve:true});
  assert.match((await tool('tiku_weekly_mistakes_render',{reportId,audience:'student'})).report,/面积转化/);
  await http('/logout',{});
  child.stdin.end();await new Promise(resolve=>child.once('exit',resolve));
});

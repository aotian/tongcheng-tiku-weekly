// Only loaded by the transport test. Fixtures never enter the teacher package.
import {syncBuiltinESMExports} from 'node:module';
import cp from 'node:child_process';
import {EventEmitter} from 'node:events';
import {writeFileSync} from 'node:fs';
const id='00000000-0000-4000-8000-000000000001';
const token='e30.'+Buffer.from(JSON.stringify({sub:id})).toString('base64url')+'.fixture';
cp.spawn=(_program,args)=>{writeFileSync(process.env.PANEL_CAPTURE,args.at(-1));const child=new EventEmitter();child.unref=()=>{};queueMicrotask(()=>child.emit('spawn'));return child;};
syncBuiltinESMExports();
globalThis.fetch=async (url,options)=>{
  const path=new URL(url).pathname; let data;
  if(path.endsWith('/token'))data={access_token:token,user:{id}};
  else if(path.endsWith('/profiles'))data=[{id,role:'teacher'}];
  else if(path.endsWith('/teacher/classes'))data={success:true,data:[{id:'c',name:'演示班',teacher_id:id}]};
  else if(path.endsWith('/class-students'))data={students:[{id:'s',full_name:'样例学生'}]};
  else if(path.endsWith('/knowledge_tree'))data=[{id:12,name:'面积转化',type:'knowledge_point',is_leaf:true}];
  else if(path.endsWith('/homework_ai_suggestions'))data=[];
  else throw Error('未预期的接口');
  return Response.json(data);
};

import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {panelReviews} from '../lib/mistake-reports.js';

export async function startPanel(service){
  const secret=()=>randomBytes(32).toString('hex');
  let ticket, cookie=secret(), origin;
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
    const end=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    if('http://'+req.headers.host!==origin)return end(403,{error:'无效主机'});
    if(req.method==='GET' && ticket && req.url==='/enter/'+ticket){
      ticket=null;
      res.writeHead(303,{Location:'/', 'Set-Cookie':'tcPanel='+cookie+'; HttpOnly; SameSite=Strict; Path=/'});return res.end();
    }
    if(!(req.headers.cookie || '').split('; ').includes('tcPanel='+cookie))return end(403,{error:'请通过 WorkBuddy 打开教师面板'});
    try{
      const files={'/':['panel.html','text/html'],'/ui.js':['ui.js','text/javascript'],'/ui.css':['ui.css','text/css']};
      if(req.method==='GET' && Object.hasOwn(files,req.url)){
        const [file,mime]=files[req.url];const bytes=await readFile(new URL(file,import.meta.url));
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});return res.end(bytes);
      }
      if(req.method==='GET' && req.url==='/status'){const s=await service.status();return end(200,{loggedIn:s.isTeacher===true});}
      if(req.method==='GET' && req.url==='/reviews')return end(200,await panelReviews(service));
      if(req.method!=='POST' || req.headers.origin!==origin || req.headers['content-type']!=='application/json')return end(403,{error:'请在教师面板操作'});
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>16384)return end(413,{error:'提交内容过长'});chunks.push(chunk);}
      const body=JSON.parse(Buffer.concat(chunks).toString());
      if(req.url==='/login'){
        if((await service.current()))return end(409,{error:'请先退出当前账号'});
        try{const result=await service.login(body.account,body.password);if(!result.isTeacher)throw Error('请使用教师账号');}
        catch(e){await service.logout();throw e;}
        return end(200,{ok:true});
      }
      if(req.url==='/logout'){await service.logout();cookie=secret();return end(200,{ok:true});}
      if(req.url==='/confirm')return end(200,await panelReviews(service,body));
      end(404,{error:'页面不存在'});
    }catch(e){end(e.status || 400,{error:e.message || '请求失败'});}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  return {entry:()=>{ticket=secret();return origin+'/enter/'+ticket;},close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})};
}

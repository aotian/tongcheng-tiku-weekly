import test from 'node:test';
import assert from 'node:assert/strict';
import {vocabularyTools} from '../lib/vocab.js';
import {generatePair} from '../lib/courseware-v2.js';
import {rhythm} from '../lib/english-quality.js';
import {verifyCourseSignature,postSignedObject} from '../lib/http.js';
import {uploadTeacherCourseware,uploadStudentCourseware} from '../lib/api.js';

test('私有开放：精确班籍、原教师、明确确认、一次执行和独立回读',async()=>{
  const target={draftId:'draft',classId:'class',studentId:'student',studentName:'Fixture'};
  let userId='teacher',calls=[],book=null,invalid=false;
  const svc={requireTeacher:async()=>({token:'fake',userId}),assertClassUsable:async()=>{},
    paperIntake:{listClassStudentsRemote:async()=>[{id:'student',full_name:'Fixture'}]}};
  const [,,preview,open]=vocabularyTools(svc,{},async({pathname,body})=>{
    assert.equal(pathname,'/api/teacher/private-vocab');
    calls.push(body.confirm);
    if(body.confirm)book='private';
    return {...target,version:'a'.repeat(64),title:'Example',words:[{word:'one',meaning:'一'}],
      wordbookId:book,ownerId:book?'student':null,isPublic:invalid};
  });
  assert.equal((await preview.execute({...target,studentName:'Different'})).ok,false);
  const a=await preview.execute(target);
  assert.equal(a.recipients,1);
  const go=confirm=>open.execute({previewId:a.previewId,confirm});
  assert.equal((await go(false)).ok,false);
  userId='another';
  assert.equal((await go(true)).ok,false);
  userId='teacher';
  assert.equal((await go(true)).verified,true);
  assert.equal((await go(true)).ok,false);
  assert.deepEqual(calls,[false,true,false]);
  invalid=true;
  assert.equal((await preview.execute(target)).ok,false);
});
test('仅国内 OSS，永久路径与签名一致，教师版不能走公开上传',async t=>{
  const key='r2-migrated/courseware/20261217/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee-tcprivate-fixture.html';
  const bucket='tongchengweilai-uploads';
  const fields={'x-oss-signature-version':'OSS4-HMAC-SHA256','x-oss-date':'20261217T000000Z',
    'x-oss-credential':'fixture/20261217/cn-zhangjiakou/oss/aliyun_v4_request',
    'x-oss-content-type':'text/html','x-oss-object-acl':'private'};
  const conditions=[{bucket},...Object.entries(fields).map(([k,v])=>({[k]:v})),['eq','$key',key],['content-length-range',4,4]];
  const policy=Buffer.from(JSON.stringify({conditions,expiration:new Date(Date.now()+60000)})).toString('base64');
  const sig={url:'https://upload.tongchengweilai.com/',key,bucket,
    fields:{...fields,key,policy,'x-oss-signature':'0'.repeat(64)},path:'/files/'+bucket+'/'+key,public_url:'https://upload.tongchengweilai.com/'+key};
  assert.equal(verifyCourseSignature(sig),sig.path);
  assert.throws(()=>verifyCourseSignature({...sig,fields:{...sig.fields,'x-oss-object-acl':'public-read'}}));
  assert.throws(()=>verifyCourseSignature(sig,5));
  for(const x of [{url:'https://upload.tongchengweilai.com.example.org/'},{url:'https://demo.oss-cn-hongkong.aliyuncs.com/'},
    {url:sig.url+'?sig=x'},{fields:{}},{fields:{...sig.fields,policy:'e30='}},{fields:{...sig.fields,key:'wrong'}},
    {path:sig.path+'?sig=1'},{bucket:'wrong'}])
    assert.throws(()=>verifyCourseSignature({...sig,...x}));
  t.mock.method(globalThis,'fetch',async(u,o)=>{assert.equal(o.redirect,'error');return new Response('');});
  assert.equal((await postSignedObject(sig,{fileName:'fixture.html',bytes:Buffer.from('demo')})).publicUrl,sig.path);
  await assert.rejects(uploadTeacherCourseware('','',{size:1,bytes:Buffer.alloc(3145729)}),/3MB/);
  await assert.rejects(uploadStudentCourseware('','',{size:1,bytes:Buffer.from('const ROLE = "teacher";')}),/教师私有/);
  assert.equal(fetch.mock.calls.length,1);
});
const stage=(id,minutes,count)=>({id,title:id,minutes,
  sentences:[{en:'It is cold today.',cn:'今天很冷。'}],
  ...(id==='vocabulary'?{words:[{en:'cold',cn:'冷的'}]}:{}),
  ...(id==='text_study'?{passageParagraphs:[{en:'It is cold today.',cn:'今天很冷。'}]}:{}),
  ...(id==='output'?{reciteLines:[{full:'It is cold today.',cn:'今天很冷。'}]}:{}),
  quickChecks:Array.from({length:count},(_,i)=>({question:id+' item '+i,source:'Private source',
    ...(id==='listening'?{listeningText:'Listen to the weather report.'}:{}),
    options:['A. yes','B. no'],answer:'A',explain:{hint:'先读题',steps:'寻找原句',pitfall:'检查否定词'}}))});
const fixture=()=>({preset:'eng',lessonKind:'unit_review',title:'Weather',classMinutes:120,stages:rhythm.map(r=>stage(...r))});
const synth=async()=>({normal:'test-normal',slow:'test-slow'});
const payload=html=>JSON.parse(html.split('const COURSE = ')[1].split(';\n  const ROLE')[0]);
test('九阶段师生同号，去重双速清单，学生无听力稿和出处',async()=>{
  const result=await generatePair(fixture(),synth);
  const [s,t]=[result.studentHtml,result.teacherHtml].map(payload);
  assert.deepEqual(s.clips,t.clips);
  assert.equal(Object.keys(s.clips).length,3);
  assert.equal(s.slides.filter(x=>x.type==='quick-check' && x.clip).length,12);
  assert.equal(result.audit.questions,30);
  assert.deepEqual(s.slides.map(x=>x.number).filter(Boolean),t.slides.map(x=>x.number).filter(Boolean));
  assert.doesNotMatch(result.studentHtml,/Private source|Listen to the weather report|speechSynthesis/);
  assert.match(result.teacherHtml,/Private source/);
  for(const alter of [x=>x.stages[3].quickChecks.pop(),x=>x.stages[4].passageParagraphs[0].cn='',
    x=>x.historyQuestions=['listening item 1'],x=>x.stages[0].quickChecks[0].source='',
    x=>x.stages[5].quickChecks[0].explain.steps='',x=>x.hiddenBrands=['Weather']]){
    const f=fixture();alter(f);await assert.rejects(generatePair(f,synth));
  }
  await assert.rejects(generatePair(fixture(),async()=>({normal:'a'.repeat(3145728),slow:'x'})),/3MB/);
});
test('上传前检查双端题序、MP3 和教师私有文件', async()=>{
  const {preflightUploadedCourseware}=await import('../lib/courseware-v2.js');
  const audio='data:audio/mpeg;base64,'+'A'.repeat(500);
  const pair=await generatePair(fixture(),async()=>({normal:audio,slow:audio}));
  const check=(s,t)=>preflightUploadedCourseware({student:{bytes:Buffer.from(s)},teacher:{bytes:Buffer.from(t)}}).issues.map(i=>i.code);
  assert.deepEqual(check(pair.studentHtml,pair.teacherHtml),[]);
  assert.ok(check(pair.teacherHtml,'').includes('TEACHER_PRIVATE'));
  assert.ok(check(pair.studentHtml.replaceAll(audio,''),pair.teacherHtml).includes('AUDIO_MISSING'));
  assert.ok(check(pair.studentHtml.replace('"number":"1"','"number":"99"'),pair.teacherHtml).includes('QUESTION_MISMATCH'));
});

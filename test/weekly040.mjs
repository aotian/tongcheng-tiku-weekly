import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHomeworkBody} from '../lib/api.js';
import {compilePlan} from '../lib/plan.js';
import {checkPublishTarget,checkSubject} from '../lib/publish-target.js';
import {renderCoursewarePair,preflightUploadedCourseware} from '../lib/courseware-v2.js';

const pack = (...items) => buildHomeworkBody({title:'混合练习',classId:'g7',dueDate:'2030-01-01',items}).items;
test('纸卷保留题号、音频、分数与选做状态，题库选择、填空不转拍照框',()=>{
  const audio='https://learn.example/files/04.mp3';
  const rows=pack({id:'original',item_type:'prompt',question_id:'choice',type:'choice',title:'04',audio_url:audio,order_index:3,score:2,response_kinds:['image']},
    {questionId:'fill',type:'blank',is_required:false,orderIndex:4});
  assert.deepEqual(rows[0],{id:'original',item_type:'question',question_id:'choice',title:'04',audio_url:audio,order_index:3,score:2,is_required:true});
  assert.equal(rows[1].is_required,false);
  assert.equal(rows[1].question_id,'fill');
});
test('无题库 ID 的选择题不可发布为拍照作业',()=>{
  for(const item of [{questionType:'单选题'},{questionType:'multiple_choice'},{options:['甲','乙']},{prompt_md:'4. Which? A. a B. b'}])
    assert.throws(()=>pack({itemType:'prompt',response_kinds:['image'],...item}),{code:'ANSWER_MODE'});
});
test('无题库 ID 的填空直接输入，主观题可输入或拍照，编程保留原设置',()=>{
  const rows=pack(...['填空题','作文','code'].map((type,i)=>({type,itemType:'prompt',prompt_md:'题干',response_kinds:i===2?['code']:['text','image'],code_languages:['cpp']})));
  assert.deepEqual(rows.map(x=>x.response_kinds),[['text'],['text','image'],['code']]);
  assert.equal(rows[1].max_files,3);
  assert.deepEqual(rows[2].code_languages,['cpp']);
});
const parse=h=>JSON.parse(h.match(/const COURSE = (.*);/)[1]);
const check=(s,t)=>preflightUploadedCourseware({student:{bytes:Buffer.from(s)},teacher:{bytes:Buffer.from(t)}}).issues;
test('双端从同一学习序列渲染，进门和收口只属于教师工具',()=>{
  for(const preset of ['math','eng','physics','chemistry','nce']){
    const p=renderCoursewarePair({preset});
    const s=parse(p.studentHtml),t=parse(p.teacherHtml);
    assert.equal(p.studentSlideCount,p.teacherSlideCount);
    assert.deepEqual(s.slides.map(x=>[x.id,x.type]),t.slides.map(x=>[x.id,x.type]));
    assert.equal(s.teacherExtras,undefined);
    assert(t.teacherExtras.some(x=>x.stage==='entrance')&&t.teacherExtras.some(x=>x.stage==='exit'));
    assert(!check(p.studentHtml,p.teacherHtml).some(x=>x.code==='PAGE_MISMATCH'));
    const changed=p.teacherHtml.replace(/const COURSE = .*;/,()=> 'const COURSE = '+JSON.stringify({...t,slides:t.slides.slice(1)})+';');
    assert(check(p.studentHtml,changed).some(x=>x.code==='PAGE_MISMATCH'));
  }
});
test('附件可下载但不能自动用 PDF 遮挡课件',()=>{
  assert(check('<dialog><iframe src="paper.pdf"></iframe></dialog>','').some(x=>x.code==='PDF_FIRST'));
  assert.deepEqual(check('<a download href="paper.pdf">打印</a>',''),[]);
});
test('错班、错课、错计划、另建同科课程均在写入之前拦截', async t=>{
  assert.throws(()=>checkSubject({name:'7年级 思维创新'},'英语'),{code:'PUBLISH_TARGET'});
  assert(compilePlan({context:{classId:'a'},step3:{homework:{classId:'b',title:'作业',items:[{questionId:'1'}],dueDate:'2030-01-01'}}}).blocked.length);
  const mock={assertClassUsable:async()=>({name:'七年级英语'})};
  const tables={class_courses:[{course_id:'c',plan_id:'p',courses:{title:'七上英语'}}],chapters:[{id:'ch',course_id:'c',title:'期末',plan_id:'p'}],lessons:[{id:'l',chapter_id:'ch',title:'加强版',topic_id:10}]};
  const previous=globalThis.fetch;t.after(()=>globalThis.fetch=previous);
  globalThis.fetch=async(url,init)=>{assert.equal(init.method,'GET');return Response.json(tables[new URL(url).pathname.split('/').pop()]);};
  const verify=(context,step1={})=>checkPublishTarget(mock,{host:'https://teach.example',token:'fixture'},{context:{classId:'a',...context},step1,step2:{student:{category:'英语'}}});
  const dest={courseId:'c',lessonId:'l',planId:'p'};
  assert.deepEqual(await verify(dest),['七年级英语','七上英语','期末','加强版']);
  for(const patch of [{courseId:'x'},{planId:'z'},{lessonId:'m'}]) await assert.rejects(verify({...dest,...patch}),{code:'PUBLISH_TARGET'});
  await assert.rejects(verify({},{createCourse:true,courseTitle:'英语加强版'}),{code:'PUBLISH_TARGET'});
  tables.lessons[0].chapter_id='unrelated';
  await assert.rejects(verify(dest),{code:'PUBLISH_TARGET'});
});

import {buildQuestionRefs} from '../lib/api.js';
test('随堂绑题混排按题型匹配作答控件',()=>{
  const refs=buildQuestionRefs({subject:'英语',questions:['choice','blank','multiple_choice','judge','open'].map((type,i)=>({questionId:String(i+1),type}))});
  assert.deepEqual(refs.groups[0].question_refs.map(q=>q.response_mode),['single_choice','short_text','multiple_choice','judge','short_text']);
});

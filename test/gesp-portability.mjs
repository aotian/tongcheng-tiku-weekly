import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTools } from '../lib/tools.js';
import { saturdayClass } from '../lib/gesp.js';

test('干净教师机读取班级证据；本机规则优先；关键词只走教师接口', async t => {
  const root=await mkdtemp(join(tmpdir(),'gesp-home-'));
  const envKey=process.platform==='win32'?'USERPROFILE':'HOME';
  const old=process.env[envKey];
  process.env[envKey]=root;
  t.after(async()=>{if(old===undefined)delete process.env[envKey];else process.env[envKey]=old;await rm(root,{recursive:true,force:true});});
  const service={requireTeacher:async()=>({host:'https://teach.tongchengweilai.com',token:'fixture',userId:'teacher'}),
    assertClassUsable:async(_h,_t,_u,id)=>({id}),classCourses:async()=>({courses:[]}),lessonCards:async()=>({cards:[]})};
  const tool=createTools(service).find(x=>x.name==='tiku_weekly_gesp');
  t.mock.method(globalThis,'fetch',async(url,req)=>{
    const u=new URL(url);
    assert.equal(req.headers.Authorization,'Bearer fixture');
    if(u.pathname==='/api/teacher/resources'){
      assert.equal(u.host,'tiku.tongchengweilai.com');
      assert.equal(u.searchParams.get('scope'),'mix');
      assert.equal(u.searchParams.get('q'),'数组');
      return Response.json({items:[{id:'q',type:'oj',oj_problem_id:'OJ1',content:'数组',correct_option:'private'}],total:1,page:1});
    }
    const rows={class_students:[{student_id:'s'}],profiles:[{id:'s'}],oj_submissions:[{status:'accepted'}],homework:[]};
    const key=u.pathname.split('/').pop();
    assert.ok(key in rows);
    return Response.json(rows[key]);
  });
  const classId='433782a9-b6ed-4e1a-a5a4-a43fbce12883';
  const evidence=await tool.execute({classId});
  assert.equal(evidence.handoverFound,false);
  assert.ok(evidence.guide.includes('GESP'));assert.equal(evidence.students[0].recentOJ.length,1);
  assert.deepEqual(evidence.homework,[]);assert.deepEqual(evidence.courses,{courses:[]});
  const dir=join(root,'.codex','skills','tongcheng-gesp-lesson-cards');
  await mkdir(dir,{recursive:true});await writeFile(join(dir,'SKILL.md'),'local');
  assert.equal((await tool.execute({classId})).guide,'local');
  assert.equal((await tool.execute({classId:saturdayClass})).handoverFound,true);
  const {questions}=await tool.execute({classId,keyword:'数组'});
  assert.equal(questions[0].oj_problem_id,'OJ1');assert.ok(!('correct_option' in questions[0]));
});

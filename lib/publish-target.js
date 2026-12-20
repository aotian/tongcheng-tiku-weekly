import {listClassCourses, listChapters, restBase} from './api.js';
import {requestJson, WeeklyError} from './http.js';

const subjects = [
  ['英语', /英语|新概念|\b(eng|english|nce\d*)\b/i],
  ['数学', /数学|(?:7|七)\s*年级\s*思维创新$|\bmath(?:ematics)?\b/i],
  ['物理', /物理|\bphysics\b/i], ['化学', /化学|\bchemistry\b/i],
  ['语文', /语文|\bchinese\b/i], ['生物', /生物|\bbiology\b/i],
];
function infer(text) {
  const names = subjects.filter(([, re]) => re.test(String(text || '')));
  return names.length === 1 ? names[0][0] : null;
}
function stop(message) { throw new WeeklyError(message, {code:'PUBLISH_TARGET'}); }

export function checkSubject(cls, subject, courseTitle) {
  const target = infer(cls.subject) || infer(cls.name);
  const course = infer(courseTitle);
  const requested = infer(subject);
  if (new Set([target,course,requested].filter(Boolean)).size > 1) {
    stop('学科不一致，请核对班级「'+cls.name+'」、课程「'+(courseTitle || '未选')+'」及学科「'+(requested || course)+'」。不能按同班学生替代学科匹配。');
  }
}

// Only authenticated rows establish a destination. Never infer it from a roster.
export async function checkPublishTarget(service, auth, draft) {
  const {host,token,userId} = auth;
  const {context:c={},step1:a={},step2:b={},step3:d={}} = draft;
  const bind = a.bindCourseToClass;
  const classId = c.classId || bind?.classId || d.homework?.classId;
  const courseId = c.courseId || bind?.courseId;
  const upload = !b.skipUpload && b.mode !== 'keep' && (b.student || b.teacher);
  const lessonWork = upload || a.addLesson || d.binding || d.tasks?.length;
  const create = a.createCourse || a.mode === 'new-course';
  if (!classId || !(lessonWork || bind || create || d.homework || d.exam)) return;
  const cls = await service.assertClassUsable(host,token,userId,classId);
  const path = [cls.name];
  const subject = (upload && (b.student?.category || b.teacher?.category || b.category ||
    b.student?.topicName || b.lessonTitle)) || c.subject || a.addLesson?.title;
  if (upload) {
    for (const role of ['student','teacher']) {
      const bytes=b[role]?.file?.bytes;
      if (!bytes) continue;
      const data=Buffer.from(bytes).toString('utf8').match(/const COURSE = (.*?);\r?\n/);
      if (data) {
        let deck;
        try { deck=JSON.parse(data[1]); } catch { stop('无法解析课件学科，请检查课件。'); }
        checkSubject(cls,deck.subjLabel || deck.subject || deck.id);
      }
    }
  }
  for (const value of [subject,d.homework?.subject,d.binding?.subject,d.exam?.subject]) checkSubject(cls,value);
  if (!lessonWork && !bind && !create) return path;
  const links = await listClassCourses(host,token,classId);
  const link = links.find(x=>x.courseId===courseId);
  if (create && (c.lessonId || c.courseId)) stop('新建课程不能沿用原课程或课次编号，请选择追加课次或清空旧目标。');
  if (create || bind) {
    let title = a.courseTitle;
    if (!create) {
      const rows = await requestJson({base:restBase(host),token,apikey:true,pathname:'/courses',params:{select:'id,title',id:'eq.'+courseId}});
      title = rows.find(x=>x.id===courseId)?.title;
      if (!title) stop('未查到待关联的课程。');
    }
    checkSubject(cls,subject,title);
    const same = infer(subject) || infer(title);
    const existing = links.find(x=>same && infer(x.title)===same && x.courseId!==courseId);
    if (existing && a.independentCourse !== true) stop('本班已有「'+existing.title+'」。请在原课程目录追加课次；确需独立课程时请明确指定 independentCourse。');
    path.push('独立课程 '+title);
  } else {
    if (!link) stop('课程没有关联到当前班级，请重新选择原课程。');
    checkSubject(cls,subject,link.title);
    if (c.planId && link.planId !== c.planId) stop('所选计划与班级课程计划不一致。');
    path.push(link.title);
  }
  if (!create && (a.addLesson?.chapterId || c.lessonId)) {
    let chapterId = a.addLesson?.chapterId;
    let lesson;
    if (c.lessonId) {
      const rows = await requestJson({base:restBase(host),token,apikey:true,pathname:'/lessons',
        params:{select:'id,title,chapter_id,topic_id',id:'eq.'+c.lessonId}});
      lesson = rows.find(x=>x.id===c.lessonId);
      if (!lesson) stop('原课次不存在，请重新选择。');
      chapterId = lesson.chapter_id;
      if (upload && b.topicMode !== 'create_and_link' && b.coursewareTopicId != null &&
          String(b.coursewareTopicId)!==String(lesson.topic_id)) stop('原课次的课件关联已改变，请重新选择课次。');
    }
    const chapter = (await listChapters(host,token,courseId)).find(x=>x.id===chapterId);
    if (!chapter || (chapter.planId && chapter.planId!==(link?.planId ?? c.planId))) stop('章节或课次不属于所选课程与计划。');
    path.push(chapter.title,lesson?.title || a.addLesson?.title);
  } else if (a.chapterTitle) path.push(a.chapterTitle,a.addLesson?.title);
  return path.filter(Boolean);
}

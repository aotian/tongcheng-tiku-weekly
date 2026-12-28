export const examMarkup = `
<details id="examManagement" hidden>
  <summary>考试管理 · 预览、重置、替换与下架</summary>
  <p class="hint">使用上方选定的班级、课程和课次。撤回任务不会自动下架考试。</p>
  <div class="actions">
    <select id="examScope"><option value="class">本班全部考试</option><option value="course">所选课程</option><option value="lesson">当前课次</option></select>
    <button type="button" id="examRefresh">查询考试</button>
  </div>
  <div id="examRows" style="overflow-wrap:anywhere"></div>
  <div id="examDetails" style="overflow-wrap:anywhere" aria-live="polite"></div>
</details>`;

export function setupExamPage({$,api,context,row,showError,refreshTasks,banner}) {
  const short=id=>id?'尾号 '+String(id).slice(-6):'';
  const box=$('examRows'), detail=$('examDetails');
  let generation=0;
  const stages={entrance:'进门考',exit:'出门清',in_class:'课中',after_class:'课后'};
  const post=(op,body)=>api('/exam/'+op,{method:'POST',headers:{'X-Weekly-Exam':'1'},body});
  function clear(){generation++;box.replaceChildren();detail.replaceChildren()}
  for(const id of ['selClass','selCourse','selLesson','examScope']) $(id).addEventListener('change',clear);
  async function refresh(){
    clear();
    const version=generation, {classId,courseId,lessonId}=context(), scope=$('examScope').value;
    const valid=()=>version===generation&&classId===context().classId;
    if(!classId||(scope!=='class'&&!courseId)||(scope==='lesson'&&!lessonId)) throw Error('请先选择对应班级、课程和课次');
    const {items}=await post('list',{classId});
    if(!valid())return;
    const visible=t=>scope==='class'||(courseId===t.courseId&&(scope==='course'||lessonId===t.lessonId));
    const slots=new Set();
    for(const e of items){
      const tasks=e.tasks.filter(visible);
      if(scope!=='class'&&!tasks.length)continue;
      const target={classId,examId:e.examId};
      const actions=[
        ['教师预览',async()=>{
          const preview=await post('preview',target);
          if(!valid())return;
          const link=document.createElement('a');
          link.href=preview.url;link.target='_blank';link.rel='noopener noreferrer';
          link.textContent='打开教师只读预览 · '+e.title;
          detail.replaceChildren(link);
        }],
        ['作答记录',async()=>{
          const data=await post('detail',target);
          if(!valid())return;
          detail.replaceChildren(e.title+' · '+short(e.examId)+' · 作答记录 '+data.submissions.length+' 人');
          for(const s of data.submissions)row(detail,[s.name||short(s.studentId),words(s.status),s.score??'未评分',s.submittedAt||'未交卷','答题 '+s.answered].join(' · '),
            [['重置预演',()=>preview('reset',{...target,studentId:s.studentId})]]);
        }],
        ['审计',async()=>{
          const history=await post('audit',target);
          if(valid())detail.replaceChildren(e.title+' · '+(history.items.map(h=>[h.at,words(h.action),words(h.actor),words(h.request.reason||''),short(h.request.studentId||h.request.newExamId)].join(' ')).join(' / ')||'暂无维护记录'));
        }],
      ];
      const live=tasks.filter(t=>t.status==='published');
      if(e.status==='published')actions.push(['下架预演',()=>preview('archive',target)]);
      row(box,[e.title,short(e.examId),words(e.status),words(e.publish_type),(e.assigned_to||[]).map(short).join('、')||'无定向名单',e.questionCount+'题',
        '交卷 '+e.submitted+' 人','作答中 '+e.pending+' 人',live.length?'已绑定 '+live.length+' 项':'无已发布绑定'].join(' · '),actions);
      for(const t of live){
        const key=t.lessonId+':'+t.stage, ref=t.lessonId+':'+e.examId;
        const conflict=slots.has(key)||slots.has(ref);
        slots.add(key);slots.add(ref);
        const select=document.createElement('select');
        select.style.maxWidth='100%';
        select.add(new Option('选择替换试卷',''));
        for(const n of items.filter(x=>x.examId!==e.examId&&x.status==='published'&&x.isPublished!==false))
          select.add(new Option(n.title+' · '+short(n.examId),n.examId));
        row(box,(conflict?'⚠ 重复阶段或引用 · ':'')+(stages[t.stage]||t.stage)+' · 任务 '+short(t.taskId)+' · 课次 '+short(t.lessonId),[
          ['替换预演',async()=>{
            if(!select.value)throw Error('请先选择替换试卷');
            await preview('replace',{...target,taskId:t.taskId,newExamId:select.value,lessonId:t.lessonId,courseId:t.courseId});
          }]]);
        box.append(select);
      }
    }
    if(!box.childNodes.length)box.textContent='当前范围暂无考试';
    async function preview(op,args){
      if(!valid())return;
      const p=await post(op,{...args,confirm:false});
      if(!valid())return;
      const lines=[p.className+' · '+p.title,p.examId,p.questionCount+' 题，已交卷 '+p.submitted+' 人，作答中 '+p.pending+' 人',
        ...p.tasks.map(t=>(stages[t.stage]||t.stage)+' · '+t.taskId+' · '+t.status)];
      if(op==='reset')lines.push(p.name+' · '+p.studentId,p.attemptStatus+' · '+(p.score??'未评分')+' · '+(p.submittedAt||'未提交')+' · 已答 '+p.answered+' 题');
      if(op==='replace')lines.push('任务 '+p.taskId+' → '+p.newTitle+' · '+p.newExamId,p.newPublishType+' '+(p.newAssignedTo||[]).join('、'));
      if(!window.confirm(lines.concat(p.risk,'确认执行'+({archive:'下架',reset:'单生重置',replace:'替换'})[op]+'？').map(words).join('\n')))return;
      clear();
      const result=await post(op,{...args,confirm:true,previewKey:p.previewKey});
      if(context().classId!==classId)return;
      banner(result.idempotent?'该操作已执行，未重复处理':'考试维护完成','ok');
      await refresh();await refreshTasks();
    }
  }
  $('examRefresh').onclick=()=>refresh().catch(showError);
  return clear;
}

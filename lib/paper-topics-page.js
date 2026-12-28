export const topicMarkup = `
<div id="topicCard" class="card" hidden>
  <h2>按知识点组卷</h2>
  <h2>按知识点组卷</h2><p class="hint">本卷已入库。选择一名学生，勾选错题，再为每道错题配两道练习。只发布逐张确认的专项卷。</p>
  <div class="grid g3">
    <div class="fieldrow"><label>本班学生</label><select id="topicStudent"></select></div>
    <div class="fieldrow"><label>已审核讲评报告编号（选填）</label><input id="topicReport"></div>
    <div class="fieldrow"><label>专项截止时间</label><input type="datetime-local" id="topicDue"></div>
  </div>
  <button type="button" id="topicLoad">从题库读取原题</button>
  <div id="topicPick" hidden>
    <p class="note">知识点可多选，不选表示全部。只为筛选范围内勾选的错题组卷。自拟题直接填文字。</p>
    <details><summary>更多设置 · 使用题库练习</summary>可在练习栏填写 # 加题库编号，替代自拟题。</details><div id="topicReceipts"></div>
    <div id="topicTags"></div>
    <input id="topicNos" placeholder="原题号，逗号分隔">
    <label><input type="checkbox" id="topicWrong"> 只看已勾选错题</label>
    <div id="topicRows"></div>
    <button type="button" class="primary" id="topicPreview">预演所选专项卷</button>
  </div>
  <div id="topicResults" aria-live="polite"></div>
</div>`;

export function setupTopics({$,api,esc,showError,banner}) {
  const card=$('topicCard'), results=$('topicResults'), student=$('topicStudent');
  let draft, rows=[], revision=0;
  const call=body=>api('/paper/topics',{method:'POST',body:{draftId:draft.id,classId:draft.classId,studentId:student.value,...body}});
  function reset(){
    revision++;
    results.replaceChildren();
    $('topicPick').hidden=true;
    $('topicRows').replaceChildren();
    rows=[];
  }
  student.onchange=()=>{reset();$('topicReport').value='';};
  $('topicReport').oninput=reset;
  function filter(){
    const ids=Array.from($('topicTags').querySelectorAll(':checked'),el=>el.value);
    const nums=$('topicNos').value.split(/[,，、\s]+/).filter(Boolean);
    for(const {row,box,check} of rows)
      box.hidden=!!((ids.length&&!ids.includes(row.knowledgeId)) || (nums.length&&!nums.includes(row.originalNo)) || ($('topicWrong').checked&&!check.checked));
  }
  card.oninput=()=>{revision++;results.replaceChildren();filter();};
  $('topicLoad').onclick=async()=>{
    try{
      reset();
      const rev=revision;
      const res=await call({action:'filter',wrongOnly:false,reportId:$('topicReport').value.trim()});
      if(rev!==revision)return;
      $('topicPick').hidden=false;
      $('topicReceipts').replaceChildren();
      for(const receipt of res.receipts){
        const line=document.createElement('p');
        line.textContent=receipt.title+' · '+(receipt.homeworkId?'已发送':'上次发送结果未知');
        if(!receipt.homeworkId){
          const btn=document.createElement('button');
          btn.textContent='仅查询发送结果';
          btn.type='button';
          btn.onclick=async()=>{
            try{
              const r=await call({action:'publish',confirm:true,reconcileOnly:true,previewId:receipt.previewId});
              line.textContent=receipt.title+' · 已发送';
            }catch(e){showError(e);}
          };
          line.append(btn);
        }
        $('topicReceipts').append(line);
      }
      $('topicWrong').checked=false;
      $('topicNos').value='';
      const tags=new Map(res.questions.map(q=>[q.knowledgeId,q.topic]));
      $('topicTags').innerHTML=Array.from(tags,([id,t])=>'<label><input type="checkbox" value="'+esc(id)+'"> '+esc(t)+' · '+esc(id)+'</label> ').join('');
      rows=res.questions.map(row=>{
        const box=document.createElement('div');
        box.className='card';
        box.innerHTML='<label><input type="checkbox"> '+esc(row.originalNo)+' · '+esc(row.topic)+' · '+esc(row.content)+'</label><div class="note">题库 '+esc(String(row.questionId).slice(-6))+'</div>';
        const check=box.querySelector('input');
        check.checked=row.wrong;
        const fields=[1,2].map(i=>{
          const field=document.createElement('textarea');
          field.placeholder='练习 '+i+' · 填写自拟题干';
          field.hidden=!check.checked;
          box.append(field);
          return field;
        });
        check.onchange=()=>fields.forEach(f=>f.hidden=!check.checked);
        $('topicRows').append(box);
        return {row,box,check,fields};
      });
    }catch(e){showError(e);}
  };
  $('topicPreview').onclick=async()=>{
    try{
      results.replaceChildren();
      const rev=++revision;
      const selected=rows.filter(r=>r.check.checked&&!r.box.hidden);
      if(!selected.length||!$('topicDue').value) return banner('请勾选错题并设置专项截止时间','warn');
      const practice=selected.flatMap(({row,fields})=>fields.map(f=>{
        const v=f.value.trim();
        return {forQuestion:row.originalNo,...(v.startsWith('#')?{questionId:v.slice(1).trim()}:{prompt:v})};
      }));
      const res=await call({action:'preview',wrongNumbers:rows.filter(r=>r.check.checked).map(r=>r.row.originalNo),
        originalNos:selected.map(r=>r.row.originalNo),dueDate:new Date($('topicDue').value).toISOString(),practice});
      if(rev!==revision)return;
      results.textContent='共 '+res.generatedCount+' 张专项卷';
      for(const p of res.papers){
        const div=document.createElement('div');
        div.className='card';
        const summary=p.title+' · '+p.questionCount+' 题 · '+p.className+' · '+p.studentName+' · 接收人数：1 · 截止 '+new Date(p.dueDate).toLocaleString();
        div.innerHTML='<strong>'+esc(summary)+'</strong><ol>'+p.items.map(i=>'<li>'+esc(i.originalNo?'原题 '+i.originalNo:'对应 '+i.forQuestion)+' · '+esc(i.content)+' · '+esc(i.questionId||'自拟')+'</li>').join('')+'</ol>';
        const btn=document.createElement('button');
        btn.type='button';
        btn.disabled=!!p.homeworkId;
        btn.textContent=p.homeworkId?'已发送':'确认发布这一卷';
        btn.onclick=async()=>{
          if(rev!==revision||!confirm('仅发布这一卷？\n'+summary))return;
          btn.disabled=true;
          try{
            const receipt=await call({action:'publish',previewId:p.previewId,confirm:true});
            btn.textContent='已发送';
          }catch(e){btn.disabled=false;showError(e);}
        };
        div.append(btn);results.append(div);
      }
    }catch(e){showError(e);}
  };
  return async d=>{
    if(d && d.id===draft?.id && !card.hidden && student.options.length>1)return;
    reset();draft=d;
    card.hidden=!(d?.commitOnly&&d.execution.status==='done');
    student.replaceChildren(new Option('选择学生',''));
    $('topicReport').value='';
    if(card.hidden)return;
    const res=await api('/class-students?classId='+encodeURIComponent(d.classId));
    if(draft===d)for(const s of res.students)student.add(new Option(s.full_name+' · '+s.id.slice(-6),s.id));
  };
}

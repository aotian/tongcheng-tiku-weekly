// Embedded in the local wizard; build every editable value as a DOM node.
export function onePageEditor(parent,reportId,request) {
  const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
  const box=node('details'), fields=node('div'), message=node('p');
  const button=(text,action)=>Object.assign(node('button',text),{type:'button',onclick:action});
  box.append(node('summary','试卷分析一页版'),fields,message);
  parent.append(box);
  box.ontoggle=async()=>{
    if(!box.open||fields.childElementCount)return;
    message.textContent='正在读取已保存的报告…';
    try{
      const {draft:d,subject,revision,choices,approved,...info}=await request({reportId});
      let editId=info.editId;
      fields.append(node('p',({math:'数学',english:'英语',it:'信息科技'}[subject]||'试卷分析')+' · 只导出一张图。分数无依据请留空，正文勿填姓名、学校和考号。'));
      const input=(target,title,obj,key,opts)=>{
        const label=node('label',title), control=node(opts?'select':['idea','stem','missed','plan','observation'].includes(key)?'textarea':'input');
        if(opts)for(const v of opts)control.add(new Option(v,v));
        control.value=key==='numbers'?obj[key].join('、'):obj[key]??'';
        control.style.cssText='width:100%;min-width:0';
        if(!opts && control.tagName==='INPUT')control.type=key==='date'?'date':'text';
        control.oninput=()=>{obj[key]=key==='numbers'?control.value.split(/[,，、]/).map(n=>n.trim()):control.value};
        label.style.cssText='display:block;margin:6px 0';
        label.append(control);target.append(label);return control;
      };
      for(const [key,title] of Object.entries({date:'日期',grade:'年级',edition:'教材版本',name:'学生姓名（选填，仅老师可填）',score:'得分（选填）',total:'满分（选填）',focus:'本次重点',detail:'重点说明'}))input(fields,title,d,key);
      fields.append(node('h3','01 知识地图 · 最多 8 行'));
      const rows=node('div');fields.append(rows);
      function paint(){
        rows.replaceChildren();
        d.rows.forEach((r,i)=>{
          const row=node('fieldset');row.append(node('legend','板块 '+(i+1)));
          input(row,'知识板块',r,'topic');input(row,'对应题（顿号分隔）',r,'numbers');
          input(row,'核心方法',r,'method');input(row,'情况',r,'status',['稳定','先补','后补']);
          if(i)row.append(button('并入上一行',()=>{
            d.rows[i-1].numbers.push(...r.numbers);d.rows.splice(i,1);paint();
          }));
          rows.append(row);
        });
      }
      paint();
      fields.append(button('增加一行',()=>{
        if(d.rows.length>=8){message.textContent='最多 8 行，请先合并。';return}
        d.rows.push({topic:'',numbers:[],method:'',status:'后补'});paint();
      }),node('h3','02 典型错题复盘'));
      const pick=input(fields,'题号',d,'number',choices.map(q=>q.number));
      const review=node('div');fields.append(review);
      function example(){
        review.replaceChildren();
        for(const [key,title] of Object.entries({stem:'题目',idea:'正确想法',missed:'本次遗漏'}))input(review,title,d,key);
      }
      pick.onchange=()=>{Object.assign(d,choices.find(q=>q.number===pick.value));example()};
      example();
      for(const [key,title] of Object.entries({observation:'学习观察',training:'下一步训练',plan:'训练安排'}))input(fields,title,d,key);
      const output=node('div');
      const submit=button('老师确认并导出 PNG',async()=>{
        const controls=fields.querySelectorAll('button,input,textarea,select');
        controls.forEach(e=>e.disabled=true);output.replaceChildren();
        message.textContent='正在检查单页排版…';
        try{
          const result=await request({reportId,revision,editId,draft:d,confirm:true});
          editId=result.editId;
          const img=node('img');img.src=result.inline;img.style.maxWidth='100%';
          const a=node('a','下载一页版 PNG');a.href=result.inline;a.download='试卷分析.png';
          output.append(img,a);
          message.textContent='已导出到 '+result.pngPath;
        }catch(e){message.textContent=e.message}
        finally{controls.forEach(e=>e.disabled=false)}
      });
      fields.append(submit,output);
      fields.oninput=()=>{output.replaceChildren();message.textContent='内容已修改，确认后导出新图。'};
      submit.disabled=!approved;
      message.textContent=approved?'请核对内容、隐私和分数后确认。':'整份审核通过后才能导出，请先处理待核对项。';
    }catch(e){message.textContent=e.message}
  };
}

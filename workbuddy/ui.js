const el=id=>document.getElementById(id);
async function api(path,body){
  const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error);return data;
}
function node(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
async function act(fn){try{el('msg').textContent='';await fn();}catch(e){el('msg').textContent=e.message;}}
function button(label,fn){const b=node('button',label);b.onclick=()=>act(async()=>{b.disabled=true;try{await fn();}finally{b.disabled=false;}});return b;}
async function refresh(){
  const {loggedIn}=await api('/status');el('login').hidden=loggedIn;el('desk').hidden=!loggedIn;el('list').replaceChildren();
  if(!loggedIn)return;
  const reports=await api('/reviews');if(!reports.length)el('list').textContent='暂无待审核草稿。';
  for(const r of reports){
    const box=node('article');box.append(node('h3','报告 '+r.reportId),node('pre',r.detail));
    const submit=async payload=>{await api('/confirm',{reportId:r.reportId,revision:r.revision,...payload});await refresh();el('msg').textContent=payload.approve?'整份报告已审核通过。':'已保存。';};
    for(const item of r.pending){
      const f=node('fieldset');f.append(node('legend',item));const choices=r.topicChoices[item];
      if(choices){
        const sel=node('select');sel.add(new Option('请选择知识点',''));sel.add(new Option('使用建议名称：'+choices.proposal,choices.proposal));
        for(const n of choices.nodes)if(n!==choices.proposal)sel.add(new Option(n,n));
        sel.value=choices.selected || '';const confirmChoice=button('保存选择',()=>submit({item,choice:sel.value}));
        f.append(sel,confirmChoice);
        sel.onchange=()=>{confirm.disabled=!choices.selected || choices.selected!==sel.value;};
      }
      const note=node('input');note.placeholder='可选备注';const confirm=button('确认此项',()=>submit({item,note:note.value}));
      confirm.disabled=!!choices && !choices.selected;f.append(note,confirm);box.append(f);
    }
    const approve=button('整份审核通过',()=>submit({approve:true}));approve.disabled=r.pending.length>0;box.append(approve);el('list').append(box);
  }
}
el('login').onsubmit=e=>{e.preventDefault();act(async()=>{const form=e.target;const body=Object.fromEntries(new FormData(form));form.elements.password.value='';await api('/login',body);await refresh();});};
el('refresh').onclick=()=>act(refresh);el('logout').onclick=()=>act(async()=>{await api('/logout',{});el('desk').hidden=true;el('list').replaceChildren();el('msg').textContent='已退出。再次登录请从 WorkBuddy 打开面板。';});act(refresh);

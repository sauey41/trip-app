import {esc,accountLabel,api} from './shared.js';

const label=level=>level==='edit'?'可修改':'仅查看';
const when=ms=>new Date(ms).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const initials=user=>esc(Array.from(user.note||user.displayName||user.username)[0]);
const joinUrl=token=>new URL('/join#'+token,location.origin).href;
const action=(name,title,extra='')=>`<button type="button" data-invite="${name}" ${extra}>${title}</button>`;

export function invitationPanel(state,assigned){
 const nearby=state.companions.filter(u=>!assigned.has(u.id));
 const pending=state.links.flatMap(link=>link.pending.map(u=>
  `<div class="request-row" data-link="${link.id}" data-person="${u.id}">
   <strong>${esc(accountLabel(u))} · ${label(link.permission)}</strong>
   ${action('approve','同意')}${action('reject','拒绝')}</div>`));
 return `${pending.length?`<section class="request-list"><h3>待确认 · ${pending.length}</h3>${pending.join('')}</section>`:''}
  <div class="people-head"><h3>常用同行人</h3>${action('manage','管理')}</div>
  ${nearby.length?`<div class="people-strip">${nearby.map(u=>action('choose',
    `<b>${initials(u)}</b><span>${u.pinned?'★ ':''}${esc(u.note||u.displayName)}</span><small>同行 ${u.count} 次</small>`,
    `data-person="${u.id}" title="${esc(accountLabel(u))}"`)).join('')}</div>`:
    '<p class="share-hint">一起参加过旅行的朋友会出现在这里。已加入本次行程的人显示在成员列表中。</p>'}
  <div class="invite-options">${action('new','邀请链接 · 二维码')}${action('search','按用户名邀请')}</div>
  <form class="invite-build" hidden>
   <div class="invite-fields">
    <label>有效期<select name="days"><option value="1">24 小时</option><option value="7" selected>7 天</option><option value="30">30 天</option></select></label>
    <label>最多加入人数<input name="limit" type="number" inputmode="numeric" min="1" max="99" value="2" required></label>
    <label>加入权限<select name="permission"><option value="view">仅查看</option><option value="edit">可修改</option></select></label>
    <label>加入方式<select name="review"><option value="yes">我确认后加入</option><option value="no">接受后直接加入</option></select></label>
   </div>
   <p class="share-hint">持有链接的人可看到标题、日期、人数和你的显示名。新账号仍需管理员批准。</p>
   <p class="invite-warning" hidden></p>
   <button data-share-grant-link type="submit">生成邀请链接和二维码</button>
  </form>
  <form class="invite-search" hidden><label>登录用户名<input name="username" required maxlength="33" placeholder="输入完整用户名" autocomplete="off"></label><button type="submit">查找</button></form>
  <p role="status" class="invite-status"></p>
  ${state.links.length?`<div class="links-head"><h3>有效邀请 · ${state.links.length}</h3>${action('refresh','刷新申请')}</div>
  ${state.links.map(l=>`<details class="invite-link" data-link="${l.id}">
   <summary>${label(l.permission)} · ${l.review?'需确认':'直接加入'} · ${l.used>=l.limit?'已满':'剩 '+(l.limit-l.used)+' 个名额'}<small>${when(l.expires)} 到期</small></summary>
   ${l.used<l.limit?`<input readonly aria-label="邀请链接" value="${esc(joinUrl(l.token))}">
   <div class="invite-controls">${action('copy','复制邀请')}${action('qr','面对面扫码')}${navigator.share?action('send','系统分享'):''}</div>
   <div class="invite-code" hidden></div>`:''}
   ${action('revoke','撤销链接')}<small>已加入的成员保留权限</small>
   <p role="status"></p></details>`).join('')}`:
  '<p class="share-hint">新朋友用邀请链接加入。直接分享给已注册账号，可在下方设置权限。</p>'}`;
}

function companionEntry(user){
 return `<form data-person="${user.id}" class="person-form">
  <h3>${esc(accountLabel(user))}</h3>
  <small>同行 ${user.count} 次 · 最近加入同一行程 ${esc(user.last.slice(0,10))}</small>
  <label>我的备注<input name="note" value="${esc(user.note)}" maxlength="32" placeholder="仅自己可见"></label>
  <div class="person-actions"><label><input type="checkbox" name="pinned" ${user.pinned?'checked':''}>置顶</label>
  <button type="submit">保存</button><button type="button" data-hide>移除</button></div></form>`;
}

export function wireInvites(dialog,{getTripId,getCsrf,refresh,selectPerson}){
 const endpoint=()=>'/api/trips/'+getTripId()+'/invites';
 const write=(path,method,data)=>api(path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':getCsrf()},body:JSON.stringify(data)});
 const people=document.createElement('dialog');
 people.className='share-dialog people-dialog';people.setAttribute('aria-label','常用同行人');
 document.body.append(people);
 async function showPeople(message=''){
  if(!people.open){people.innerHTML='<p>正在加载…</p>';people.showModal();}
  try{
   const {companions,hidden}=await api('/api/companions');
   people.innerHTML=`<div class="share-dialog-head"><h2>常用同行人</h2><button type="button" aria-label="关闭" data-close>×</button></div>
    <p>按置顶、同行次数和最近同行时间排列。移除只影响自己的常用列表，不影响已共享的旅行。</p>
    <p role="status">${esc(message)}</p>
    ${companions.map(companionEntry).join('')||'<p class="share-hint">和朋友加入同一趟旅行后，就能在这里设置备注和置顶。</p>'}
    ${hidden.length?`<details><summary>已移除的同行人 · ${hidden.length}</summary>
     ${hidden.map(u=>`<form data-person="${u.id}" class="person-form"><h3>${esc(accountLabel(u))}</h3><button type="submit">恢复到常用列表</button></form>`).join('')}
    </details>`:''}`;
   people.scrollTop=0;
  }catch(err){people.innerHTML='<p>'+esc(err.message)+'</p><button type="button" data-close>关闭</button>';}
 }
 document.querySelector('#companions').addEventListener('click',()=>showPeople());
 people.addEventListener('click',e=>{
  if(e.target===people||e.target.closest('[data-close]'))people.close();
  if(e.target.closest('[data-hide]')&&confirm('移除后将清除私人备注和置顶，可在列表底部恢复同行人。已分享的权限保持不变。'))void savePerson(e.target.form,true);
 });
 people.addEventListener('submit',e=>{e.preventDefault();void savePerson(e.target,false);});
 async function savePerson(form,hidden){
  const fields=form.elements;
  form.inert=true;
  try{
   await write('/api/companions/'+form.dataset.person,'PUT',{note:fields.note?.value||'',pinned:!!fields.pinned?.checked,hidden});
   await showPeople(hidden?'已移除。':fields.note?'已保存。':'已恢复。');
   if(dialog.open)await refresh();
  }catch(err){form.inert=false;people.querySelector('[role=status]').textContent=err.message;}
 }
 const message=text=>{const node=dialog.querySelector('.invite-status');if(node)node.textContent=text;};
 const warn=form=>{
  const review=form.elements.review.value==='yes',edit=form.elements.permission.value==='edit';
  const warning=form.querySelector('.invite-warning');warning.hidden=review&&!edit;
  warning.textContent=(review?'':'链接转发后，其他已获批账号也能直接加入。')+(edit?'成员可以改动共同路线、上传资料并使用 AI 对话。':'');
 };
 dialog.addEventListener('change',e=>{if(e.target.closest('.invite-build'))warn(e.target.form);});
 dialog.addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.target;if(form.inert)return;
  const data=Object.fromEntries(new FormData(form));
  form.inert=true;message('');
  try{
   if(form.matches('.invite-search')){
    const person=await write('/api/trips/'+getTripId()+'/shares','POST',data);
    if(form.isConnected)selectPerson(person);
   }else{
    const link=await write(endpoint(),'POST',{days:Number(data.days),limit:Number(data.limit),permission:data.permission,review:data.review==='yes'});
    if(!form.isConnected)return;
    await refresh();
    const details=dialog.querySelector('[data-link="'+link.id+'"].invite-link');
    if(details){details.open=true;details.scrollIntoView({block:'nearest'});message('邀请已生成，可复制链接或当面扫码。');}
   }
  }catch(err){if(form.isConnected)message(err.message);}
  finally{form.inert=false;}
 });
 dialog.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-invite]');if(!btn)return;
  const task=btn.dataset.invite;
  if(task==='manage'){await showPeople();return;}
  if(task==='choose'){selectPerson({id:btn.dataset.person});return;}
  if(task==='new'||task==='search'){
   const build=dialog.querySelector('.invite-build'),search=dialog.querySelector('.invite-search');
   const form=task==='new'?build:search;
   const wasHidden=form.hidden;
   build.hidden=search.hidden=true;message('');
   form.hidden=!wasHidden;
   if(wasHidden){form.scrollIntoView({block:'nearest'});if(task==='search')form.elements.username.focus();}
   return;
  }
  const block=btn.closest('[data-link]'),id=block?.dataset.link;
  const input=block?.querySelector('input'),note=block?.querySelector('[role=status]');
  btn.disabled=true;
  try{
   if(task==='copy'){
    try{await navigator.clipboard.writeText(input.value);note.textContent='邀请链接已复制。';}
    catch{input.focus();input.select();note.textContent='请复制已选中的邀请链接。';}
   }else if(task==='qr'){
    const box=block.querySelector('.invite-code');box.hidden=!box.hidden;
    if(!box.hidden){
     const {qrcode}=await import('./qrcode.js');
     const qr=qrcode(0,'M');qr.addData(input.value);qr.make();
     box.innerHTML=qr.createSvgTag({cellSize:5,scalable:true})+'<small>使用手机相机扫码加入</small>';
     box.scrollIntoView({block:'nearest'});
    }
   }else if(task==='send')await navigator.share({title:'贝克旅行 · 同行邀请',url:input.value});
   else{
    if(task==='revoke'&&!confirm('撤销这条邀请和待处理的申请？已加入的成员不受影响。'))return;
    if(task==='revoke')await write(endpoint()+'/'+id,'DELETE');
    else if(task==='approve'||task==='reject')await write(endpoint()+'/'+id,'PATCH',{userId:block.dataset.person,action:task});
    if(!btn.isConnected)return;
    await refresh();
    message(({revoke:'链接已撤销。',approve:'已同意加入。',reject:'已拒绝申请。',refresh:'已刷新。'})[task]);
   }
  }catch(err){if(err.name!=='AbortError'){if(note)note.textContent=err.message;else message(err.message);}}
  finally{btn.disabled=false;}
 });
}

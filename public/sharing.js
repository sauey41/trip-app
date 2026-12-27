import {invitationPanel,wireInvites} from './invites.js';
import {api,esc,tripPath,accountLabel} from './shared.js';

export function createSharingUI({getTripId,getTripTitle,getCsrf,openTemplate}){
 const button=document.querySelector('#share-trip-button');
 const dialog=document.createElement('dialog');
 dialog.className='share-dialog';
 dialog.setAttribute('aria-label','分享旅行');
 document.body.append(dialog);
 let version=0,busy=false;
 const shareUrl=()=>new URL(tripPath(getTripId()),location.origin).href;
 const feedback=text=>{const node=dialog.querySelector('.share-feedback');if(node)node.textContent=text;};
 const levels=permission=>`<option value="view">仅查看</option><option value="edit" ${permission==='edit'?'selected':''}>可修改</option>`;
 const close='<button type="button" data-share-close aria-label="关闭分享窗口">×</button>';
 function badge(state){
  const count=state.links.reduce((sum,l)=>sum+l.pending.length,0);
  button.textContent=count?'分享旅行 · '+count:'分享旅行';
  button.title=count?count+' 位同行者等待确认':'邀请和管理同行人';
 }
 function render(state){
  badge(state);
  const assigned=new Set(state.shares.map(s=>s.userId));
  const available=state.eligible.filter(u=>!assigned.has(u.id));
  dialog.innerHTML=`<div class="share-dialog-head"><div><small>同行共享</small><h2>${esc(getTripTitle())}</h2></div>${close}</div>
   <p>同行者会看到同一份行程和图片参考。预订、票券及其附件按各自的可见范围展示。</p>
   ${invitationPanel(state,assigned)}
   <h3>直接授权给已有账号</h3>
   <div class="share-grant-row"><label>成员<select id="share-member">
    <option value="">请选择同行者</option>
    ${available.map(u=>`<option value="${esc(u.id)}">${esc(accountLabel(u))}</option>`).join('')}</select></label>
    <label>权限<select id="share-level">${levels('view')}</select></label>
    <button type="button" data-share-grant disabled>确认分享</button></div>
    <p class="share-hint" data-access-note aria-live="polite">仅查看可以阅读行程，不能更改内容。</p>
   <div class="share-link-row"><label>已授权成员专用链接<input id="share-link" type="text" readonly value="${esc(shareUrl())}"></label>
    <button type="button" data-share-copy>复制链接</button></div>
   <p class="share-feedback" role="status">请先授权再发送链接，收到链接的人仍需登录。</p>
   <h3>已分享成员 · ${state.shares.length}</h3>
   <div class="share-members">${state.shares.map(s=>`<div class="share-member"><strong>${esc(accountLabel(s))}</strong>
    <select data-share-select="${esc(s.userId)}" aria-label="${esc(accountLabel(s))}的权限">${levels(s.permission)}</select>
    <button type="button" data-share-save="${esc(s.userId)}">保存</button>
    <button type="button" data-share-remove="${esc(s.userId)}">撤销</button></div>`).join('')||'<p class="share-hint">只有你能打开这份行程。</p>'}</div>
   <section class="share-alternative"><h3>想让朋友复制一份自己改？</h3>
    <p>模板发布后，任何持有链接的人都能阅读路线文字。套用后双方独立编辑。</p>
    <button type="button" data-share-template>预览攻略模板</button></section>
   <section class="share-alternative"><h3>发布到攻略社区</h3>
    <p>任何访客都能查看并复制公开版。MiMo 会先筛选目的地，核对后再发布。</p>
    <a href="/discover?publish=${encodeURIComponent(getTripId())}">整理公开版 →</a></section>`;
 }
 async function refresh(ticket){
  const path='/api/trips/'+getTripId();
  const [state,extra]=await Promise.all([api(path+'/shares'),api(path+'/invites')]);
  if(ticket===version&&dialog.open)render({...state,...extra});
 }
 wireInvites(dialog,{getTripId,getCsrf,refresh:()=>refresh(version),selectPerson(person){
  const select=dialog.querySelector('#share-member');
  if(dialog.querySelector('[data-share-select="'+person.id+'"]')){
   dialog.querySelector('.invite-status').textContent='该成员已经加入，请在下方管理权限。';return;
  }
  if(![...select.options].some(o=>o.value===person.id))select.add(new Option(accountLabel(person),person.id));
  select.value=person.id;select.dispatchEvent(new Event('change',{bubbles:true}));
  const level=dialog.querySelector('#share-level');
  level.value='view';level.dispatchEvent(new Event('change',{bubbles:true}));
  dialog.querySelector('.invite-status').textContent='已选中 '+select.selectedOptions[0].textContent+'，请确认权限。';
  select.closest('.share-grant-row').scrollIntoView({block:'center'});
 }});
 button.addEventListener('click',async()=>{
  const ticket=++version;busy=false;
  dialog.innerHTML='<p class="share-loading">正在读取分享设置…</p>';dialog.showModal();
  try{await refresh(ticket);}
  catch(error){if(ticket===version)dialog.innerHTML=`<div class="share-dialog-head"><h2>分享旅行</h2>${close}</div><p class="share-feedback">${esc(error.message)}</p>`;}
 });
 dialog.addEventListener('change',event=>{
  if(event.target.id==='share-member')dialog.querySelector('[data-share-grant]').disabled=!event.target.value;
  if(event.target.id==='share-level')dialog.querySelector('[data-access-note]').textContent=event.target.value==='edit'?
   '可修改的成员能编辑共同路线、上传资料，也能使用这趟旅行的 AI 对话。':'仅查看可以阅读行程，不能更改内容。';
 });
 dialog.addEventListener('click',async event=>{
  if(event.target===dialog||event.target.closest('[data-share-close]')){dialog.close();return;}
  const target=event.target.closest('button');
  if(!target||busy)return;
  const ticket=version;
  if(target.hasAttribute('data-share-template')){dialog.close();openTemplate();return;}
  if(target.hasAttribute('data-share-copy')){
   const input=dialog.querySelector('#share-link');
   try{await navigator.clipboard.writeText(input.value);if(ticket===version)feedback('已复制，只有获授权的成员才能打开。');}
   catch{if(ticket===version){input.focus();input.select();feedback('请复制已选中的链接。');}}
   return;
  }
  const grant=target.hasAttribute('data-share-grant'),remove=target.hasAttribute('data-share-remove');
  const userId=grant?dialog.querySelector('#share-member').value:target.dataset.shareSave||target.dataset.shareRemove;
  if(!userId)return;
  const member=target.closest('.share-member');
  const name=grant?dialog.querySelector('#share-member').selectedOptions[0].textContent:member.querySelector('strong').textContent;
  if(remove&&!confirm('撤销 '+name+' 对本次行程的访问权限？'))return;
  busy=true;target.disabled=true;
  try{
   const path=`/api/trips/${getTripId()}/shares/${userId}`;
   if(remove)await api(path,{method:'DELETE',headers:{'X-CSRF-Token':getCsrf()}});
   else await api(path,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':getCsrf()},
    body:JSON.stringify({permission:grant?dialog.querySelector('#share-level').value:member.querySelector('select').value})});
   if(ticket!==version||!dialog.open)return;
   await refresh(ticket);
   if(ticket===version)feedback(remove?'已撤销访问权限。':grant?'已授权给 '+name+'，现在可以复制链接。':'权限已更新。');
  }catch(error){if(ticket===version)feedback(error.message);}
  finally{if(ticket===version){busy=false;target.disabled=grant&&!dialog.querySelector('#share-member')?.value;}}
 });
 return {
  async check(id){
   const ticket=version;
   try{const state=await api('/api/trips/'+id+'/invites');if(version===ticket&&id===getTripId())badge(state);}catch{}
  },
  close(){version++;button.textContent='分享旅行';if(dialog.open)dialog.close();}
 };
}

import {api,esc,tripPath,accountLabel} from './shared.js';
import {applyTripTheme} from './theme.js';
applyTripTheme();
const token=location.hash.slice(1);
const content=document.querySelector('#invitation'),notice=document.querySelector('[role=status]');
const post=(path,csrf)=>api('/api/invites/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{})},body:JSON.stringify({token})});
const button=(text,action)=>`<button class="primary" type="button" data-action="${action}">${text}</button>`;
let session;
async function draw(){
 notice.textContent='';
 try{
  if(!/^[a-f0-9]{64}$/.test(token))throw Error('邀请链接不完整，请重新打开原链接。');
  const [info,auth]=await Promise.all([post('preview'),api('/api/session')]);
  session=auth;
  if(info.state==='denied')throw Error('无法使用这条邀请，请联系旅行创建者。');
  const date=[...new Set([info.startDate,info.endDate].filter(Boolean))].join(' — ');
  let actions;
  if(info.state==='joined')actions=`<a class="planner-primary" href="${esc(tripPath(info.tripId))}">打开已加入的行程</a>`;
  else if(info.state==='full')actions='<p>邀请名额已满，请联系旅行创建者。</p>';
  else if(info.state==='pending')actions='<p>已提交申请，等待创建者确认。通过后也可从「我的旅行」进入。</p>'+button('刷新申请状态','refresh');
  else if(!auth.authenticated)actions=button('登录后接受邀请','login')+'<a data-action="register" href="/register?next=/join#'+token+'">没有账号？先注册</a>';
  else actions='<p>当前账号 '+esc(accountLabel(auth))+'</p>'+button(info.review?'申请加入':'接受邀请并加入','accept');
  content.innerHTML=`<p>${esc(info.inviter)} 邀请你同行</p><h1>${esc(info.title)}</h1>
   <p>${esc(date||'日期待定')} · 已有 ${info.count} 人</p>
   <div class="join-access"><strong>${info.permission==='view'?'仅查看':'可修改'} · ${info.review?'需创建者确认':'接受后即可加入'}</strong>
   <p>加入后可查看共同路线和图片参考。同行者可看到你的显示名称和用户名。</p></div>
   <small>邀请有效至 ${new Date(info.expires).toLocaleString('zh-CN')}</small>
   <div class="join-actions">${actions}</div>`;
 }catch(error){
  content.innerHTML='<h1>暂时无法加入</h1><p>'+esc(error.message)+'</p>'+button('重新检查','refresh');
 }
}
content.addEventListener('click',async e=>{
 const btn=e.target.closest('button');if(!btn)return;
 if(btn.dataset.action==='login'){location.href='/login?next=/join#'+token;return;}
 btn.disabled=true;
 try{
  if(btn.dataset.action==='accept'){
   const result=await post('accept',session.csrf);
   if(result.state==='joined'){location.replace(tripPath(result.tripId));return;}
  }
  await draw();
 }catch(error){notice.textContent=error.message;btn.disabled=false;if(error.status===401)await draw();}
});
window.addEventListener('hashchange',()=>location.reload());
void draw();

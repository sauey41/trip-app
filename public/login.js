import {api,safeLoginNext} from './shared.js';
import {applyTripTheme} from './theme.js';
applyTripTheme();
const form=document.querySelector('#login'),error=document.querySelector('#error'),intro=document.querySelector('#login-intro'),heading=document.querySelector('.login-card h1');
const next=safeLoginNext(new URLSearchParams(location.search).get('next')||'/');
const returnHash=(next==='/join'&&/^#[a-f0-9]{64}$/.test(location.hash))||(next.startsWith('/trips/')&&location.hash==='#share')?location.hash:'';
const back=role=>role!=='owner'&&next==='/admin'?'/':next+returnHash;
const nextSuffix=next==='/'?'':'?next='+encodeURIComponent(next)+returnHash;
let ready=false,submitting=false;
const footnote=document.querySelector('.login-card>small');
const viaTrip=next.startsWith('/trips/'),viaTemplate=next.startsWith('/templates/');
let mode=location.pathname==='/register'?'register':'login',configured=false,needsOwnerClaim=false;

function draw(){
 let title,description,button,confirm='';
 if(!configured){
  title='第一次出发，<br><em>建立管理员账号。</em>';
  description='设置唯一的登录用户名与密码，另外选择你喜欢的显示名称。';button='建立账号并进入';
  confirm='<label>再次输入密码<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="512" required></label>';
 }else if(needsOwnerClaim){
  title='升级账号，<br><em>行程继续。</em>';
  description='为现有管理密码指定登录用户名和显示名称。原密码继续使用。';button='确认管理员账号';
 }else if(mode==='register'){
  title='加入旅途，<br><em>留下你的故事。</em>';
  description='注册后需等待管理员批准，获批后即可登录。';button='注册';
  confirm='<label>再次输入密码<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="512" required></label>';
 }else{
  title='下一站，<br><em>我们一起。</em>';
  description=returnHash==='#share'?'登录旅行创建者账号后，将打开分享设置。':next==='/join'&&returnHash?'登录后将返回邀请页。确认接受后才会加入旅行。':viaTrip?'请使用同行者授权的账号登录，登录后将打开共享行程。':next.startsWith('/discover')?'登录后将回到攻略社区，可以复制路线或管理自己的公开攻略。':viaTemplate?'登录后将返回攻略模板，你可以保存一份自己的行程。':'登录后查看行程，和同行者一起安排每一天。';button='登录';
 }
 const creating=!configured||needsOwnerClaim||mode==='register';
 footnote.hidden=creating;
 const nickname=creating?'<label>显示名称（可选）<input name="displayName" autocomplete="nickname" maxlength="32" placeholder="你希望大家怎么称呼你"></label><small>可与别人重名，也可稍后修改。</small>':'';
 heading.innerHTML=title;intro.textContent=description;
 const actions=configured&&!needsOwnerClaim?(mode==='register'?`<button type="button" data-mode="login">登录</button><button class="primary" type="submit">${button}</button>`:`<button class="primary" type="submit">${button}</button><button type="button" data-mode="register">注册</button>`):`<button class="primary" type="submit">${button}</button>`;
 form.innerHTML=`<label>登录用户名<input name="username" autocomplete="username" minlength="2" maxlength="32" required autofocus></label>${creating?'<small>2–32 个字，可用汉字、字母、数字、下划线和短横线。</small>':''}${nickname}<label>密码${creating&&!needsOwnerClaim?'（至少 12 个字符）':''}<input name="password" type="password" autocomplete="${creating?'new-password':'current-password'}" minlength="12" maxlength="512" required></label>${confirm}<label class="show-password"><input type="checkbox" data-show-password>显示密码</label><div class="account-actions">${actions}</div>`;
}

form.addEventListener('change',event=>{
 if(!event.target.matches('[data-show-password]'))return;
 for(const input of form.querySelectorAll('[name=password],[name=confirmPassword]'))input.type=event.target.checked?'text':'password';
});
form.addEventListener('click',event=>{
 if(!ready||submitting)return;
 const target=event.target.closest('[data-mode]');if(!target)return;
 const username=form.elements.username.value;
 mode=target.dataset.mode;
 history.replaceState(null,'',(mode==='register'?'/register':'/login')+nextSuffix);
 error.textContent='';error.classList.remove('success');draw();form.elements.username.value=username;
});
try{
 const state=await api('/api/session');
 form.removeAttribute('aria-busy');
 if(state.authenticated)location.replace(back(state.role));
 else{configured=state.configured;needsOwnerClaim=state.needsOwnerClaim;draw();ready=true;}
}catch(e){error.textContent='登录页面加载失败，请重试。';form.innerHTML='<button type="button" class="primary">重新加载</button>';form.querySelector('button').onclick=()=>location.reload();}

form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(!ready||submitting)return;
 submitting=true;
 const button=form.querySelector('button[type="submit"]');button.disabled=true;
 error.textContent='';error.classList.remove('success');
 try{
  const username=form.elements.username.value.trim(),password=form.elements.password.value,confirmPassword=form.elements.confirmPassword?.value,displayName=form.elements.displayName?.value;
  if(confirmPassword!==undefined&&password!==confirmPassword)throw new Error('两次输入的密码不一致');
  if(!configured){await api('/api/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,confirmPassword})});configured=true;needsOwnerClaim=true;}
  if(needsOwnerClaim){
   await api('/api/owner/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password,confirmPassword:password,displayName})});needsOwnerClaim=false;
  }else if(mode==='register'){
   await api('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password,confirmPassword,displayName})});
   mode='login';history.replaceState(null,'','/login'+nextSuffix);draw();
   form.elements.username.value=username;error.classList.add('success');error.textContent=next==='/join'&&returnHash?'注册已提交。管理员批准后，请在此登录或重新打开邀请链接。':'注册申请已提交，请等待管理员批准。';return;
  }
  const result=await api('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  location.replace(back(result.role));
 }catch(e){error.textContent=e.message;}
 finally{submitting=false;button.disabled=false;}
});

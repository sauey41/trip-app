import {api,esc,tripPath} from './shared.js';
import {templateOutline} from './template-copy.js';
import {applyTripTheme} from './theme.js';

const id=location.pathname.split('/').at(-1);
const message=document.querySelector('[role="status"]'), content=document.querySelector('#template-content');
try{
 const [template,session]=await Promise.all([api('/api/templates/'+id),api('/api/session')]);
 applyTripTheme(template);
 document.title=template.title+' · 旅行攻略模板';
 content.innerHTML=`<header><p class="template-kicker">旅行攻略模板</p><h1>${esc(template.title)}</h1>
  <p>${template.days.length} 天 · ${template.days.reduce((sum,day)=>sum+day.stops.length,0)} 个地点 · ${template.copies} 人已套用</p>
  <form><label>出发日期（可稍后填写） <input type="date" name="startDate"></label><button class="planner-primary" type="submit">用这个模板</button></form></header>
  <div>${templateOutline(template)}</div>`;
 message.textContent='';
 const form=content.querySelector('form');
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!session.authenticated){
   const date=new FormData(form).get('startDate');
   if(date)try{sessionStorage.setItem('template-date:'+id,date);}catch{}
   location.href='/login?next='+encodeURIComponent(location.pathname);
   return;
  }
  const button=form.querySelector('button');button.disabled=true;
  try{
   const result=await api('/api/templates/'+id+'/use',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},
    body:JSON.stringify({startDate:new FormData(form).get('startDate')})});
   try{sessionStorage.removeItem('template-date:'+id);}catch{}
   location.href=tripPath(result.id)+'?plan=1';
  }catch(error){message.textContent=error.message;button.disabled=false;}
 });
 try{form.elements.startDate.value=sessionStorage.getItem('template-date:'+id)||'';}catch{}
}catch(error){
 message.textContent=error.status===404?'这个模板链接已失效。':error.message;
}

import {api,esc} from './shared.js';
import {timelineItems} from './branches.js';

function nodePreview(stop) {
 const details=[stop.location,stop.transport,stop.description,stop.tips,stop.cost,stop.alternative,
  ...stop.shops.flatMap(shop=>[shop.name,shop.detail,shop.location,shop.tag]),
  ...stop.preparations.map(item=>item.title),...stop.extensions.flatMap(item=>[item.title,item.body])].filter(Boolean);
 return `<li><strong>${esc([stop.time,stop.title].filter(Boolean).join(' · '))}</strong>
  ${details.length?`<ul class="template-details">${details.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}</li>`;
}

export function templateOutline(template) {
 return template.days.map((day,index)=>{
  const stops=new Map(day.stops.map(stop=>[stop.id,stop]));
  return `<details class="template-day"><summary>第 ${index+1} 天 · ${esc(day.city)}</summary>
   ${[day.cityEn,day.theme,day.intro].filter(Boolean).map(text=>`<p>${esc(text)}</p>`).join('')}
   <ol>${timelineItems(day).map(item=>{
    if(item.stop)return nodePreview(item.stop);
    const g=item.group;
    return `<li><strong>${esc([g.time,g.title].filter(Boolean).join(' · '))}</strong>
     <p>${esc(g.mergeNote)}</p>
     ${g.preparations.map(p=>`<p>${esc(p.title)}</p>`).join('')}
     ${g.options.map(o=>`<details><summary>${esc(o.title)}</summary>
      <p>${esc(o.condition)}</p><ol>${o.stopIds.map(id=>nodePreview(stops.get(id))).join('')}</ol></details>`).join('')}</li>`;
   }).join('')}</ol></details>`;
 }).join('');
}

export function createTemplateShare(getContext) {
 const dialog=document.createElement('dialog');
 dialog.className='planner-dialog template-share';
 dialog.setAttribute('aria-labelledby','template-share-title');
 dialog.innerHTML='<header><h2 id="template-share-title">分享攻略模板</h2><button type="button" data-close-template aria-label="关闭">×</button></header><div class="planner-body"></div><footer><p role="status"></p></footer>';
 document.body.append(dialog);
 const body=dialog.querySelector('.planner-body'),status=dialog.querySelector('[role="status"]');
 let state,context,busy=false;
 const endpoint=()=>'/api/trips/'+context.id+'/template';
 function render(){
  const published=state.published;
  const url=published?new URL('/templates/'+published.id,location.origin).href:'';
  body.innerHTML=`<p>任何持有链接的人都能浏览。请先展开检查要分享的路线文字，朋友登录后即可套用。</p>
   <p>模板保留地点、攻略、分支和待办。预订、票券、照片、附件、执行记录和出行日期不随模板分享。</p>
   ${published?`<label>模板链接 <input aria-label="模板链接" readonly value="${esc(url)}"></label>
    <p>${published.copies} 人已套用</p><div class="template-actions">
    <button type="button" data-template="copy">复制链接</button>
    <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">打开已发布模板 ↗</a>
    <button type="button" data-template="revoke">撤回链接</button></div>`:''}
   <h3>${esc(state.draft.title)}</h3>${templateOutline(state.draft)}
   <button type="button" class="planner-primary" data-template="publish" ${state.draft.days.some(day=>day.stops.length)?'':'disabled'}>${published?'更新模板':'生成模板链接'}</button>`;
 }
 dialog.querySelector('[data-close-template]').addEventListener('click',()=>{if(!busy)dialog.close();});
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 body.addEventListener('click',async event=>{
  const button=event.target.closest('[data-template]');if(!button||busy)return;
  const action=button.dataset.template;
  if(action==='copy'){
   const input=body.querySelector('input[readonly]');
   try{await navigator.clipboard.writeText(input.value);status.textContent='模板链接已复制';}
   catch{input.focus();input.select();status.textContent='已选中链接，可手动复制';}
   return;
  }
  if(action==='revoke'&&!window.confirm('撤回此模板链接？朋友已套用的副本仍可使用。'))return;
  busy=true;button.disabled=true;
  try{
   const next=await api(endpoint(),{method:action==='publish'?'PUT':'DELETE',
    headers:{'Content-Type':'application/json','X-CSRF-Token':context.csrf},
    body:JSON.stringify({revision:state.revision})});
   state.published=next.published;
   render();
   status.textContent=next.published?'模板已发布，可以复制链接':'模板链接已撤回';
  }catch(error){status.textContent=error.message;}
  finally{busy=false;button.disabled=false;}
 });
 return {async open(){
  if(dialog.open)return;
  context=getContext();busy=true;state=null;body.textContent='正在载入模板预览…';status.textContent='';dialog.showModal();
  try{state=await api(endpoint());render();}
  catch(error){body.textContent=error.message;}
  finally{busy=false;}
 }};
}

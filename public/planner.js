import {wireSort} from './sort.js';
import {illustration,estimatedPairs} from './journey.js';
import {api,esc,mapUrl,showsResource} from './shared.js';
import {activeStops,timelineItems,pruneRouteGroups} from './branches.js';
import {automaticStopMap,stopResourceRows} from './reading.js';
import {googlePlaceLink,placeFromLink} from './place-links.js';

export const navigationUrl = place => showsResource(place,'map') ? stopResourceRows(place,'map')[0]?.url || automaticStopMap(place) : '';

export function placeThumb(place, key='', {photos=true,city=''}={}) {
 const photo = photos && showsResource(place,'photos') && place.photos?.[0];
 let src = photo ? '/api/photos/'+encodeURIComponent(photo.id) : '';
 const picture=illustration(place,city);
 const fallback=picture?'/assets/places/'+picture+'.jpg':'';
 if (!src && key && place.location && !/^(待定|待确认|以.+为准)/.test(place.location)) {
  const params = new URLSearchParams({center:place.location,zoom:'15',size:'160x160',scale:'2',
   markers:'size:small|color:blue|'+place.location,key});
  src = 'https://maps.googleapis.com/maps/api/staticmap?'+params;
 }
 if(!src)src=fallback;
 return `<span class="place-thumb" title="${photo?'行程照片':src===fallback?'地点、区域或活动示意图':'地图预览'}"><span aria-hidden="true">⌖</span>${src?`<img src="${esc(src)}" data-fallback="${esc(fallback)}" alt="" loading="lazy" referrerpolicy="origin">`:''}</span>`;
}

export function restoreThumbnail(event){
 const image=event.target;
 if(!image.matches('.place-thumb img'))return;
 if(image.dataset.fallback&&image.getAttribute('src')!==image.dataset.fallback)image.src=image.dataset.fallback;
 else image.hidden=true;
}

export function moveItem(items, from, to) {
 if(from===to || from<0 || to<0 || from>=items.length || to>=items.length) return;
 items.splice(to,0,items.splice(from,1)[0]);
}

const button = (action,label,attributes='') => `<button type="button" data-plan-action="${action}" ${attributes}>${label}</button>`;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
const handle = () => '<button type="button" class="plan-grip" aria-label="拖动排序，也可用上下方向键">⠿</button>';
const row = (index,body) => `<li class="plan-row" data-rank="${index}">${handle()}${body}</li>`;

export function createPlanner({getContext,onSaved,getMapKey}) {
 const dialog=document.createElement('dialog');
 dialog.className='planner-dialog';
 dialog.setAttribute('aria-labelledby','planner-title');
 dialog.innerHTML='<header><h2 id="planner-title">调整行程</h2><button type="button" data-plan-action="close" aria-label="关闭调整行程">×</button></header><div class="planner-body"></div><footer><p role="status"></p><button type="button" class="planner-primary" data-plan-action="save">保存行程</button></footer>';
 document.body.append(dialog);
 const body=dialog.querySelector('.planner-body'), status=dialog.querySelector('[role="status"]');
 let draft, context, dayIndex, editing, dirty=false, busy=false, sorting=false, changedTimeOrder=false, openDetails=new Set();
 const day=()=>draft.days[dayIndex];
 const selectedStop=()=>day()?.stops.find(stop=>stop.id===editing?.stopId);
 const selectedShop=()=>day()?.stops.find(stop=>stop.id===editing?.shopStop)?.shops?.[editing?.shopIndex];
 const updateStatus=text=>{status.textContent=text;};
 function markChanged(message='有未保存的修改'){dirty=true;updateStatus(message);}
 function close(){
  if(busy)return;
  if(!dirty&&!hasFormChanges()||window.confirm('放弃这次未保存的调整？'))dialog.close();
 }
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;cancelSort();editing=null;draft=null;body.replaceChildren();});
 dialog.addEventListener('error',restoreThumbnail,true);
 const headers=()=>({'Content-Type':'application/json','X-CSRF-Token':context.csrf});
 const labelDay=(d,i)=>`第 ${i+1} 天 ${d.date?d.date.slice(5):''} · ${d.city}`;
 function formMarkup(){
  const stop=selectedStop()||editing.values||{};
  const existing=!!editing.stopId;
  return `<form id="planner-place-form" class="planner-form">
   <h3 class="wide">${existing?'编辑地点':'添加地点'}</h3>
   <label class="wide">地点或活动名称 <input name="title" required maxlength="180" placeholder="例如 小樽运河散步" value="${esc(stop.title||'')}"></label>
   <label>开始时间 <input name="time" type="time" value="${esc(stop.time||'')}"></label>
   <label>结束时间 <input name="endTime" type="time" value="${esc(stop.endTime||'')}"></label>
   ${existing?'':'<details class="wide planner-more"><summary>从 Google 地图或 MiMo 填入</summary><div class="planner-form">'}
   ${existing?'':`<label class="wide">一句话速记 <textarea name="quick" maxlength="500" rows="2" placeholder="下午三点去札幌啤酒博物馆，留一个小时"></textarea></label>
   ${button('ai','用 MiMo 整理')}`}
   <label class="wide">Google 地图链接 <input name="mapLink" type="url" maxlength="2048" value="${esc(stop.mapLink||'')}" placeholder="粘贴地图的分享链接"></label>
   <span class="planner-map-tools">${button('map','从链接填入')} <a href="${esc(mapUrl(stop.location||day().city))}" target="_blank" rel="noopener noreferrer">打开 Google 地图 ↗</a></span>
   <label class="wide">导航地点 <input name="location" maxlength="300" placeholder="填写地址或地图上的地点名称" value="${esc(stop.location||'')}"></label>
   ${existing?'':'</div></details><details class="wide planner-more"><summary>交通与安排</summary><div class="planner-form">'}
   <label class="wide">从上一站到这里 · 交通方式和用时 <input name="transport" maxlength="4000" placeholder="例如地铁约 25 分钟" value="${esc(stop.transport)}"></label>
   ${stop.layout==='area'?'':`<label class="wide">摘要 · 这一站做什么 <textarea name="description" maxlength="10000" rows="2" placeholder="显示在标题下方">${esc(stop.description||'')}</textarea></label>`}
   <label class="wide">提醒 · 需要留意什么 <textarea name="tips" maxlength="10000" rows="2" placeholder="显示在提示框内">${esc(stop.tips||'')}</textarea></label>
   ${existing?'':'</div></details>'}
   <div class="planner-form-buttons wide">${button('cancel-form','取消')}<button type="submit">${existing?'应用到草稿':'加入草稿'}</button></div>
  </form>`;
 }
 function shopsMarkup(stop) {
  const shops=stop.shops||[], identity=`data-stop="${esc(stop.id)}"`;
  return `<details data-plan-details="shops:${esc(stop.id)}"><summary>${shops.length?'推荐店铺 · '+shops.length:'推荐店铺'}</summary>
   <p>${button('new-shop','＋ 添加店铺',identity)}</p>
   <ol class="plan-list" data-list="shops:${esc(stop.id)}">${shops.map((shop,i)=>row(i,
    `${placeThumb(shop,getMapKey(),{photos:false})}<strong>${esc(shop.name)}</strong><div class="plan-row-actions">${button('edit-shop','编辑',`${identity} data-shop="${i}"`)}${button('promote-shop','转为地点',`${identity} data-shop="${i}"`)}${button('remove-shop','移除',`${identity} data-shop="${i}"`)}</div>`
   )).join('')}</ol></details>`;
 }
 function stopMarkup(stop,nested=false){
  const identity=`data-stop="${esc(stop.id)}"`;
  return `<div class="plan-stop-main">${placeThumb(stop,getMapKey(),{city:day().city})}<div><strong>${esc(stop.title)}</strong><small>${esc([stop.time,stop.endTime].filter(Boolean).join('–')||'时间待定')}</small></div></div>
   <div class="plan-row-actions">${button('edit','编辑',identity)}${button('remove','移除',identity)}
   ${!nested&&draft.days.length>1?`<label class="plan-move-label"><span class="sr-only">移动 ${esc(stop.title)}</span><select data-move-stop="${esc(stop.id)}"><option value="">移到另一天</option>${draft.days.map((d,i)=>i===dayIndex?'':`<option value="${i}">${esc(labelDay(d,i))}</option>`).join('')}</select></label>`:''}</div>
   ${shopsMarkup(stop)}`;
 }
 function render() {
  const details=[...body.querySelectorAll('details')];
  if(details.length)openDetails=new Set(details.filter(item=>item.open).map(item=>item.dataset.planDetails));
  const scroll=body.scrollTop;
  const d=day();
  const adding=editing&&!editing.type&&!editing.stopId&&!editing.shopStop;
  const top=`<div class="planner-toolbar"><label>日期 <select data-planner-day>${draft.days.map((entry,i)=>`<option value="${i}" ${i===dayIndex?'selected':''}>${esc(labelDay(entry,i))}</option>`).join('')}</select></label>${adding?'':button('new-day','＋ 加一天')+(d?button('edit-day','改日期')+button('add','＋ 加地点'):'')}</div>`;
  if(editing?.type==='day'){
   const current=editing.existing?d:null;
   body.innerHTML=top+`<form id="planner-day-form" class="planner-form">
    <label>${current?'修改日期':'日期'} <input name="date" type="date" value="${esc(current?.date)}"></label>
    <label class="wide">城市或路线 <input name="city" required maxlength="180" value="${esc(current?.city)}"></label>
    <div class="planner-form-buttons wide">${button('cancel-form','取消')}<button type="submit" class="planner-primary">${current?'应用日期':'添加一天'}</button></div></form>`;
  }else if(editing?.type==='estimates'){
   body.innerHTML=`<form id="estimate-form"><h3>预计路程时间</h3><p>MiMo 按地点和交通方式估算，实际用时受班次和路况影响。勾选要保留的建议。</p>
    ${editing.values.map((value,index)=>`<label class="estimate-choice"><input type="checkbox" checked name="pair" value="${index}"><span>${esc(value.from)} → ${esc(value.to)}<strong>${esc(value.mode)} · 约 ${value.minutes} 分钟</strong></span></label>`).join('')}
    <div class="planner-form-buttons">${button('cancel-form','取消')}<button type="submit" class="planner-primary">应用所选建议</button></div></form>`;
  }else if(editing?.type==='shop'){
   const shop=selectedShop();
   body.innerHTML=top+`<form id="planner-shop-form" class="planner-form"><h3 class="wide">${shop?'编辑店铺':'添加店铺'}</h3>
    <label class="wide">店铺名称 <input name="name" required maxlength="180" value="${esc(shop?.name)}"></label>
    <label class="wide">导航地点 <input name="location" maxlength="300" value="${esc(shop?.location)}"></label>
    <label class="wide">安排 <textarea name="detail" maxlength="1000" rows="3">${esc(shop?.detail)}</textarea></label>
    <div class="planner-form-buttons wide">${button('cancel-form','取消')}<button type="submit" class="planner-primary">应用修改</button></div></form>`;
  }else if(editing){
   body.innerHTML=top+formMarkup();
  }else{
   const list=d?timelineItems(d):[];
   const missing=d?estimatedPairs(activeStops(d)).length:0;
   const estimateButton=missing?button('estimate','MiMo 估算交通 · '+Math.min(missing,40)+' 段'):'';
   const hint=sorting?'拖动左侧手柄或点箭头排序，原时间保留。':list.length>1?'拖动左侧手柄调整顺序。时间可以在地点内修改。':'';
   body.innerHTML=(sorting?'':top+estimateButton)+`${hint?'<p class="planner-hint">'+hint+'</p>':''}<ol class="plan-list" data-list="timeline">${list.map((item,i)=>{
    if(item.stop)return row(i,stopMarkup(item.stop));
    const g=item.group;
    const details=`<details data-plan-details="group:${esc(g.id)}"><summary>${esc(g.title)} · ${g.options.length} 个方案</summary>${g.options.map(o=>
     `<section class="plan-option"><h4>${esc(o.title)} ${button('add','＋ 加地点',`data-option="${esc(o.id)}"`)}</h4><ol class="plan-list" data-list="option:${esc(o.id)}">${o.stopIds.map((id,n)=>row(n,stopMarkup(d.stops.find(s=>s.id===id),true))).join('')}</ol></section>`).join('')}</details>`;
    return row(i,details);
   }).join('')}</ol>${!list.length?'<p>添加第一站，就可以开始排行程。</p>':''}`;
  }
  if(sorting){
   for(const entry of body.querySelectorAll('.plan-row')){
    const shops=entry.querySelector(':scope > [data-plan-details^="shops:"]');
    if(shops&&shops.querySelectorAll('.plan-row').length<2)shops.remove();
    const count=entry.parentElement.children.length;
    if(count<2){entry.querySelector('.plan-grip').disabled=true;continue;}
    const index=Number(entry.dataset.rank);
    entry.insertAdjacentHTML('beforeend',`<div class="sort-arrows">
     <button type="button" data-shift="-1" aria-label="上移" ${index===0?'disabled':''}></button>
     <button type="button" data-shift="1" aria-label="下移" ${index===count-1?'disabled':''}></button>
    </div>`);
   }
  }
  for(const details of body.querySelectorAll('details'))details.open=openDetails.has(details.dataset.planDetails);
  body.scrollTop=editing?0:scroll;
 }
 function reorder(list,from,to){
  if(from===to)return;
  const d=day();
  if(list==='timeline'){
   const items=timelineItems(d);
   moveItem(items,from,to);
   const stops=new Map(d.stops.map(stop=>[stop.id,stop]));
   d.stops=items.flatMap(item=>item.stop?[item.stop]:item.group.options.flatMap(option=>option.stopIds.map(id=>stops.get(id))));
  }else if(list.startsWith('option:')){
   const option=d.routeGroups.flatMap(g=>g.options).find(o=>o.id===list.slice(7));
   moveItem(option.stopIds,from,to);
   const inOption=new Set(option.stopIds),stops=new Map(d.stops.map(stop=>[stop.id,stop]));
   let index=0;
   d.stops=d.stops.map(stop=>inOption.has(stop.id)?stops.get(option.stopIds[index++]):stop);
  }else{
   const stop=d.stops.find(s=>s.id===list.slice(6));
   moveItem(stop.shops,from,to);
  }
  changedTimeOrder ||= !list.startsWith('shops:');
  markChanged(changedTimeOrder?'已移到第 '+(to+1)+' 位，请核对时间和路线':'店铺顺序已调整');
  render();
  const moved=[...body.querySelectorAll('[data-list]')].find(element=>element.dataset.list===list)
   ?.querySelector(`:scope > [data-rank="${to}"] > .plan-grip`);
  moved?.focus({preventScroll:true});
  moved?.scrollIntoView({block:'nearest'});
 }
 body.addEventListener('keydown',event=>{
  const grip=event.target.closest('.plan-grip');
  if(!grip||!['ArrowUp','ArrowDown'].includes(event.key)||busy)return;
  event.preventDefault();
  const row=grip.parentElement, list=row.parentElement, from=Number(row.dataset.rank);
  const to=from+(event.key==='ArrowUp'?-1:1);
  if(to>=0&&to<list.children.length)reorder(list.dataset.list,from,to);
 });
 const cancelSort=wireSort(body,{
  start(event){
   if(busy)return;
   const row=event.target.closest('.plan-row');
   if(!row)return;
   const grip=event.target.closest('.plan-grip');
   if(!grip&&(event.pointerType!=='mouse'||event.target.closest('button,select,summary,input,a,label')))return;
   return {row,rows:[...row.parentElement.children],scroll:body};
  },
  drop:({from,to,row})=>reorder(row.parentElement.dataset.list,from,to)
 });
 body.addEventListener('click',event=>{
  const arrow=event.target.closest('[data-shift]');
  if(!arrow||busy)return;
  const row=arrow.closest('.plan-row'),from=Number(row.dataset.rank);
  reorder(row.parentElement.dataset.list,from,from+Number(arrow.dataset.shift));
 });
 function appendStop(values,optionId){
  const d=day(),option=d.routeGroups?.flatMap(g=>g.options).find(o=>o.id===optionId);
  const stop={id:newId(),kind:'walk',status:option?'optional':'planned',layout:'standard',...values};
  if(option){
   const previous=option.stopIds.at(-1);
   const index=previous?d.stops.findIndex(s=>s.id===previous)+1:d.stops.length;
   d.stops.splice(index,0,stop);option.stopIds.push(stop.id);
  }else d.stops.push(stop);
 }
 const hasFormChanges=()=>!!body.querySelector('form[data-changed]');
 body.addEventListener('invalid',event=>{const section=event.target.closest('details');if(section)section.open=true;},true);
 body.addEventListener('input',event=>{const form=event.target.closest('form');if(form)form.dataset.changed='true';});
 body.addEventListener('change',event=>{
  const input=event.target;
  if(input.matches('[data-planner-day]')){
   if(busy){input.value=dayIndex;return;}
   if(hasFormChanges()&&!window.confirm('放弃正在填写的内容？')){input.value=dayIndex;return;}
   dayIndex=Number(input.value);editing=null;render();
  }
  if(input.matches('[data-move-stop]')&&input.value){
   const from=day(),to=draft.days[Number(input.value)],index=from.stops.findIndex(s=>s.id===input.dataset.moveStop);
   if(index<0||!to||to===from)return;
   to.stops.push(from.stops.splice(index,1)[0]);markChanged('地点已移到 '+labelDay(to,draft.days.indexOf(to)));render();
  }
 });
 body.addEventListener('submit',event=>{
  event.preventDefault();
  if(busy)return;
  const data=new FormData(event.target);
  if(event.target.id==='estimate-form'){
   const selected=data.getAll('pair');
   if(!selected.length){updateStatus('请先选择要应用的路段');return;}
   for(const index of selected){
    const {stopId,...estimate}=editing.values[Number(index)];
    day().stops.find(s=>s.id===stopId).travelEstimate=estimate;
   }
  }else if(event.target.id==='planner-day-form'){
   const date=data.get('date'),city=data.get('city').trim();
   if(!city){updateStatus('请输入城市或路线');return;}
   const current=editing.existing?day():null;
   if(date&&draft.days.some(d=>d!==current&&d.date===date)){updateStatus('这一天已有安排，请从日期列表选择');return;}
   const replacedStart=!!current?.date&&current.date===draft.startDate;
   const replacedEnd=!!current?.date&&current.date===draft.endDate;
   const changed=current||{id:newId(),stops:[],routeGroups:[]};
   if(!current)draft.days.push(changed);
   Object.assign(changed,{date,city});
   draft.days.sort((a,b)=>a.date&&b.date?a.date.localeCompare(b.date):Number(!a.date)-Number(!b.date));
   dayIndex=draft.days.indexOf(changed);
   const dates=draft.days.map(d=>d.date).filter(Boolean);
   if(replacedStart)draft.startDate=dates[0]||'';
   if(replacedEnd)draft.endDate=dates.at(-1)||'';
   if(date){
    if(!draft.startDate||date<draft.startDate)draft.startDate=date;
    if(!draft.endDate||date>draft.endDate)draft.endDate=date;
   }
  }else if(event.target.id==='planner-shop-form'){
   const name=data.get('name').trim();
   if(!name){updateStatus('请输入店铺名称');return;}
   const parent=day().stops.find(stop=>stop.id===editing.shopStop);
   const shop={name,location:data.get('location').trim()||name,detail:data.get('detail').trim()};
   if(selectedShop())Object.assign(selectedShop(),shop);
   else (parent.shops??=[]).push(shop);
  }else{
   const values=Object.fromEntries(['title','location','mapLink','time','endTime','transport','tips'].map(k=>[k,data.get(k).trim()]));
   if(data.has('description'))values.description=data.get('description').trim();
   if(!values.title){updateStatus('请输入地点或活动名称');return;}
   if(values.mapLink&&!googlePlaceLink(values.mapLink)){const section=event.target.elements.mapLink.closest('details');if(section)section.open=true;updateStatus('请粘贴 Google 地图分享链接');return;}
   const stop=selectedStop();
   if(stop)Object.assign(stop,values);else appendStop(values,editing.optionId);
  }
  editing=null;markChanged('已加入草稿，点击「保存行程」后生效');render();
 });
 dialog.addEventListener('click',async event=>{
  const b=event.target.closest('[data-plan-action]');if(!b||busy)return;
  const action=b.dataset.planAction;
  if(action==='close'){close();return;}
  if(action==='save'){
   if(editing){
    const form=body.querySelector('form');
    if(!form||form.id==='estimate-form'){updateStatus('请先确认或取消路程建议');return;}
    form.requestSubmit();
    if(editing)return;
   }
   if(!dirty){dialog.close();return;}
   busy=true;b.disabled=true;body.inert=true;updateStatus('正在保存…');
   try{
    const result=await api('/api/trips/'+context.id,{method:'PUT',headers:headers(),body:JSON.stringify({revision:context.revision,trip:draft})});
    const savedDay=day()?.id;
    dirty=false;dialog.close();onSaved(context.id,result,savedDay);
   }catch(error){updateStatus(error.status===409?'行程已被其他人更新。请关闭编辑器、刷新后再调整。':error.message);}
   finally{busy=false;b.disabled=false;body.inert=false;}
   return;
  }
  if(action==='estimate'){
   const pairs=estimatedPairs(activeStops(day()));
   if(!pairs.length)return;
   busy=true;body.inert=true;updateStatus('MiMo 正在按相邻地点和交通方式估算…');
   try{
    const {suggestions}=await api('/api/trips/'+context.id+'/travel-estimates',{method:'POST',headers:headers(),
     body:JSON.stringify({city:day().city,pairs:pairs.slice(0,40).map(({from,to,transport})=>({from,to,transport:transport.slice(0,160)}))})});
    if(!suggestions.length){updateStatus('地点不够明确，请先填写导航地点或手动补充用时。');return;}
    editing={type:'estimates',values:suggestions.map(({index,mode,minutes})=>({...pairs[index],mode,minutes}))};
    updateStatus('确认后再保存行程');render();
   }catch(error){updateStatus(error.message);}
   finally{busy=false;body.inert=false;}
   return;
  }
  if(action==='map'||action==='ai'){
   const form=body.querySelector('form');
   if(action==='map'){
    const place=placeFromLink(form.elements.mapLink.value.trim());
    if(!place){updateStatus('请粘贴 Google 地图分享链接');return;}
    form.elements.mapLink.value=place.mapLink;
    if(place.location){
     if(!form.elements.location.value)form.elements.location.value=place.location;
     if(!form.elements.title.value)form.elements.title.value=place.location.slice(0,180);
    }
    form.dataset.changed='true';
    updateStatus(place.location?'检查地点名称和时间后加入行程':'短链接已保留，请填写地点名称');
    return;
   }
   const text=form.elements.quick.value.trim();
   if(!text){updateStatus('先写一句地点和安排');return;}
   busy=true;b.disabled=true;updateStatus('MiMo 正在整理…');
   try{
    const result=await api('/api/trips/'+context.id+'/quick-place',{method:'POST',headers:headers(),body:JSON.stringify({text})});
    for(const field of ['title','location','time','endTime','description'])if(result[field]&&!form.elements[field].value)form.elements[field].value=result[field];
    if(result.description){
     const section=form.elements.description.closest('details');
     if(section)section.open=true;
    }
    form.dataset.changed='true';updateStatus('已填入建议，请检查后加入行程');
   }catch(error){updateStatus(error.message);}
   finally{busy=false;b.disabled=false;}
   return;
  }
  if(hasFormChanges()&&!window.confirm('放弃正在填写的内容？'))return;
  if(action==='cancel-form'){editing=null;updateStatus(dirty?'有未保存的修改':'');render();return;}
  if(action==='new-day')editing={type:'day'};
  if(action==='edit-day')editing={type:'day',existing:true};
  if(action==='add')editing={optionId:b.dataset.option};
  if(action==='edit')editing={stopId:b.dataset.stop};
  if(action==='edit-shop'||action==='new-shop')editing={type:'shop',shopStop:b.dataset.stop,shopIndex:Number(b.dataset.shop)};
  if(action==='remove'){
   const d=day(),stop=d.stops.find(s=>s.id===b.dataset.stop);
   if(!stop||!window.confirm('从行程移除「'+stop.title+'」？保存后生效。'))return;
   d.stops=d.stops.filter(s=>s.id!==stop.id);pruneRouteGroups(d);markChanged();
  }
  if(action==='promote-shop'||action==='remove-shop'){
   const stop=day().stops.find(s=>s.id===b.dataset.stop), index=Number(b.dataset.shop),shop=stop.shops[index];
   if(!shop)return;
   if(action==='remove-shop'&&!window.confirm('移除店铺「'+shop.name+'」？保存后生效。'))return;
   if(action==='promote-shop'){
    const option=day().routeGroups?.flatMap(g=>g.options).find(o=>o.stopIds.includes(stop.id));
    appendStop({title:shop.name,location:shop.location||shop.name,description:shop.detail||''},option?.id);
   }
   stop.shops.splice(index,1);
   markChanged(action==='promote-shop'?'已转为独立地点，可拖动调整位置':undefined);
  }
  render();
 });
 function open(stopId,estimate=false,sortOnly=false){
  if(dialog.open)return;
  context=getContext();draft=structuredClone(context.trip);dayIndex=context.dayIndex;
  sorting=sortOnly;
  dialog.classList.toggle('sorting',sorting);
  dialog.querySelector('#planner-title').textContent=sorting?'拖动排序 · 第 '+(dayIndex+1)+' 天':'调整行程';
  dialog.querySelector('[data-plan-action="save"]').textContent=sorting?'保存顺序':'保存行程';
  editing=stopId?{stopId}:draft.days.length?null:{type:'day'};dirty=false;busy=false;changedTimeOrder=false;openDetails=new Set();body.replaceChildren();
  updateStatus('');render();dialog.showModal();
  if(stopId)body.querySelector('[name=transport]').focus();
  if(estimate)body.querySelector('[data-plan-action="estimate"]')?.click();
 }
 return {open,firstStop(){
  open();
  if(!editing&&day()&&!day().stops.length){
   editing={};render();
   body.querySelector('[name=title]').focus({preventScroll:true});
   updateStatus('只填名称即可保存');
  }
 },openSort(move){
  if(dialog.open)return;
  open(null,false,true);
  if(move)reorder('timeline',move.from,move.to);
 }};
}

// Build calendar days in UTC so changing time zones or daylight saving cannot skip a date.
export function tripDates(start,end){
 if(!start&&!end)return [''];
 if(!start)throw Error('请先选择出发日期。');
 const date=value=>{
  const time=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)throw Error('请检查日期。');
  return time;
 };
 const from=date(start),to=date(end||start);
 if(to<from)throw Error('返程日期不能早于出发日期。');
 const count=(to-from)/86400000+1;
 if(count>60)throw Error('单次行程最多 60 天，请缩短日期范围。');
 return Array.from({length:count},(_,i)=>new Date(from+i*86400000).toISOString().slice(0,10));
}

export function createTripStarter(getCsrf,onCreated) {
 const dialog=document.createElement('dialog');
 dialog.className='planner-dialog';
 dialog.setAttribute('aria-labelledby','new-trip-title');
 dialog.innerHTML=`<header><h2 id="new-trip-title">新建行程</h2><button type="button" aria-label="关闭">×</button></header>
  <div class="planner-body"><form class="planner-form">
   <label class="wide">目的地 <input required name="city" maxlength="80" placeholder="例如北海道"></label>
   <label>出发日期（选填）<input type="date" name="date"></label>
   <label>返程日期（选填）<input type="date" name="endDate"></label>
   <p class="wide starter-summary" aria-live="polite"></p>
   <button type="submit" class="planner-primary wide">创建并添加地点</button>
  </form></div><footer><p role="status"></p></footer>`;
 document.body.append(dialog);
 const form=dialog.querySelector('form'), submit=form.querySelector('button'), status=dialog.querySelector('[role="status"]');
 const summary=form.querySelector('.starter-summary');
 function refreshDates(){
  const {date,endDate}=form.elements;
  endDate.min=date.value;
  try{
   const days=tripDates(date.value,endDate.value);
   summary.textContent=endDate.value?'共 '+days.length+' 天，自动生成每天的行程页。':'可以先建一天，确定日期后再补充。';
   status.textContent='';
   return days;
  }catch(error){summary.textContent='';status.textContent=error.message;}
 }
 form.addEventListener('input',refreshDates);
 dialog.querySelector('header button').addEventListener('click',()=>{if(!submit.disabled)dialog.close();});
 dialog.addEventListener('cancel',event=>{if(submit.disabled)event.preventDefault();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const {city:raw,date}=Object.fromEntries(new FormData(form)), city=raw.trim();
  if(!city){status.textContent='请输入目的地';return;}
  const dates=refreshDates();
  if(!dates)return;
  submit.disabled=true;status.textContent='正在创建…';
  try{
   const result=await api('/api/trips',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':getCsrf()},
    body:JSON.stringify({trip:{schemaVersion:1,title:city,cityTo:city,travelers:'人数待定',startDate:date,endDate:dates.at(-1),
     days:dates.map(day=>({id:newId(),city,date:day,stops:[]})),bookings:[],tickets:[],notes:[],checklist:[]}})});
   dialog.close();onCreated(result.id);
  }catch(error){status.textContent=error.message;}
  finally{submit.disabled=false;}
 });
 return {open(){if(!dialog.open){form.reset();refreshDates();dialog.showModal();form.elements.city.focus();}}};
}

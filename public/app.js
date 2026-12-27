import {createTripFinder} from './trip-finder.js';
import {readable} from './reading.js';
import {renderStopCard,previousToBranch,icon,groupViews} from './stop-card.js';
import {api,requireSession,compareBookingTime,esc,labels,mapUrl,safeUrl,tripPath,tripIdFromPath} from './shared.js';
import {wireAttachmentPreview} from './preview.js';
import {pendingPreparationCount} from './preparations.js';
import {createChatUI} from './chat.js';
import {createSharingUI} from './sharing.js';
import {createAccountUI} from './account.js';
import {ownsRecord,recordVisibilityLabel} from './record-privacy.js';
import {applyTripTheme} from './theme.js';
import {activeStops,timelineItems} from './branches.js';
import {branchCard} from './branch-view.js';
import {stopTimeText} from './schedule.js';
import {legRow,estimatedPairs} from './journey.js';
import {createPlanner,createTripStarter,placeThumb,navigationUrl,restoreThumbnail} from './planner.js';
import {mountAtlas} from './live-map.js';
import {createDayView,showWeather,estimateButton} from './day-view.js';
import {wirePhotos} from './lens.js';
import {wireSort} from './sort.js';
import {createTemplateShare} from './template-copy.js';
applyTripTheme();
const content=document.querySelector('#content'),tabs=[['itinerary','walk','行程'],['bookings','calendar','预订'],['chat','chat','AI 对话'],['map','map','地图'],['tickets','ticket','票券']];
let revision=0,branchSaving=false,participants=[],recordFilter='all',trip,tripId,session,permission='view',selected=0,view='itinerary',collapsedStops=new Set(),tripRequest=0;
let staticMapKey='';
const openShareAfterLoad=location.hash==='#share';
const openPlannerAfterLoad=new URLSearchParams(location.search).get('plan')==='1';
const canEdit=()=>permission==='owner'||permission==='edit';
const link=(url,text,cls='map-link')=>safeUrl(url)?`<a class="${cls}" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${text} ${icon('arrow')}</a>`:'';
const attachment=a=>a?`<button type="button" class="map-link preview-button" data-preview="${esc(a.id)}" data-name="${esc(a.name)}">${icon('ticket')}预览附件 ${icon('arrow')}</button>`:'<small class="no-attachment">暂无附件 · 以文字信息为准</small>';
const empty=text=>`<div class="empty-state">${text}${canEdit()?'<br><a href="/admin">前往后台编辑 ↗</a>':''}</div>`;
const dateLabel=date=>date?date.slice(5).replace('-','/'):'待定';
const heading=(title,sub,tag='')=>`<section class="day-heading"><div class="heading-line"><h2>${esc(title)} <span>· ${esc(sub)}</span></h2>${tag?`<span class="theme">${esc(tag)}</span>`:''}</div></section>`;
const destinationText=raw=>String(raw||'').trim().replace(/\s*[、，,＋+＆&]\s*/g,'&');
const tripDate=(start,end)=>start&&end&&start.slice(0,4)===end.slice(0,4)?`${start.replaceAll('-','.')} — ${end.slice(5).replace('-','.')}`:[start,end].filter(Boolean).map(d=>d.replaceAll('-','.')).join(' — ');
const destination=()=>{const raw=(trip.cityTo||trip.days[0]?.city||'目的地').trim(),places=raw.split(/\s*[、，,＋+＆&]\s*/).filter(Boolean);return places.length>1&&places.length<=4?places.map(esc).join('<em>&amp;</em>'):esc(raw);};
function renderStats(){document.querySelector('.stats').innerHTML=`<span>${icon('calendar')}${trip.days.length} 天行程</span><span>${icon('walk')}${esc(trip.travelers)}</span><span class="pending-stat"><button type="button" aria-haspopup="dialog">${icon('check')}${pendingPreparationCount(trip)} 项待办</button></span>`;}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-view-group]');
 if(!button)return;
 const section=button.closest('[data-parallel]'),id=button.dataset.viewGroup;
 groupViews.set(section.dataset.parallel,id);
 for(const tab of section.querySelectorAll('[data-view-group]'))tab.setAttribute('aria-pressed',String(tab===button));
 for(const body of section.querySelectorAll('[data-group-body]'))body.hidden=body.dataset.groupBody!==id;
});
function positionResourceMenu(menu){
 const footer=menu.closest('.card-footer');
 const panel=menu.querySelector('.resource-options');
 const trigger=menu.querySelector('summary');
 const bounds=footer.getBoundingClientRect();
 const nav=document.querySelector('.bottom-nav');
 const viewport=window.visualViewport;
 const top=viewport?.offsetTop||0;
 const bottom=Math.min(top+(viewport?.height||window.innerHeight),nav?.getBoundingClientRect().top??Infinity);
 const below=bottom-bounds.bottom-14;
 const above=bounds.top-top-14;
 const openAbove=below<Math.min(200,panel.scrollHeight+2)&&above>below;
 menu.classList.toggle('resource-above',openAbove);
 menu.style.setProperty('--resource-max',Math.max(72,openAbove?above:below)+'px');
 const left=Math.max(0,Math.min(trigger.getBoundingClientRect().left-bounds.left,bounds.width-panel.offsetWidth));
 menu.style.setProperty('--resource-left',left+'px');
}
content.addEventListener('toggle',event=>{
 const menu=event.target;
 if(!menu.matches?.('.resource-menu[open]'))return;
 for(const other of content.querySelectorAll('.resource-menu[open]'))if(other!==menu)other.open=false;
 positionResourceMenu(menu);
},true);
document.addEventListener('click',event=>{
 for(const menu of content.querySelectorAll('.resource-menu[open]'))if(!menu.contains(event.target))menu.open=false;
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||event.defaultPrevented)return;
 const menu=content.querySelector('.resource-menu[open]');
 if(!menu)return;
 const focusedInside=menu.contains(document.activeElement);
 menu.open=false;
 if(focusedInside)menu.querySelector('summary').focus({preventScroll:true});
});
function repositionResourceMenu(){
 const menu=content.querySelector('.resource-menu[open]');
 if(menu&&menu.getBoundingClientRect().width)positionResourceMenu(menu);
}
window.addEventListener('resize',repositionResourceMenu);
window.addEventListener('scroll',repositionResourceMenu,{passive:true});
const localScheduleValues=new Map(),openSchedule=new Set();
const scheduleKey=day=>tripId+'|'+day?.id;
function scheduleValues(day){
 const key=scheduleKey(day);
 if(!localScheduleValues.has(key)){
  let values={};
  try{values=JSON.parse(localStorage.getItem('schedule:'+key)||'{}')||{};}catch{}
  localScheduleValues.set(key,values);
 }
 return localScheduleValues.get(key);
}
const visibleStopTime=(stop,day)=>stopTimeText(stop,day,scheduleValues(day));
function scheduleControls(day){
 if(!day.scheduleInputs?.length)return '';
 const values=scheduleValues(day);
 return `<details class="schedule-adjust" data-schedule-key="${esc(scheduleKey(day))}" ${openSchedule.has(scheduleKey(day))?'open':''}><summary>按实际时间推算</summary><p>可只填写已知时间。结果仅在本机显示。已有预约以商家确认的时间为准。</p>
 ${day.scheduleInputs.map(row=>`<label>${esc(row.title)}<input type="time" data-schedule-input="${esc(row.key)}" value="${esc(values[row.key]||'')}"></label>`).join('')}</details>`;
}
content.addEventListener('toggle',event=>{
 const section=event.target,key=section.dataset?.scheduleKey;
 if(!key||!section.isConnected)return;
 if(section.open)openSchedule.add(key);else openSchedule.delete(key);
},true);
content.addEventListener('input',event=>{
 const key=event.target.dataset.scheduleInput;
 if(!key)return;
 const day=trip.days[selected],values=scheduleValues(day);
 if(!day.scheduleInputs?.some(row=>row.key===key))return;
 values[key]=event.target.value;
 try{localStorage.setItem('schedule:'+tripId+'|'+day.id,JSON.stringify(values));}catch{}
 const byId=new Map(day.stops.map(stop=>[stop.id,stop]));
 for(const slot of content.querySelectorAll('[data-schedule-time]')){
  const stop=byId.get(slot.dataset.scheduleTime);
  if(stop)slot.textContent=visibleStopTime(stop,day);
 }
});
function stopCard(stop,index,stops,preview=false,previous=stops[index-1]){
 const day=trip.days[selected];
 const editUrl=canEdit()?'/admin?trip='+encodeURIComponent(tripId)+'&stop='+encodeURIComponent(stop.id):'';
 return renderStopCard(stop,index,stops,{
  day,previous,preview,editUrl,staticMapKey,time:visibleStopTime(stop,day),
  editable:canEdit()&&!preview,folded:collapsedStops.has(stop.id)&&!preview
 });
}
function itinerary(d,weekday){
 const active=activeStops(d),done=active.filter(s=>s.progress==='completed').length;
 const indexById=new Map(active.map((s,i)=>[s.id,i]));
 const rows=timelineItems(d).map(item=>{
  if(item.stop)return stopCard(item.stop,indexById.get(item.stop.id),active);
  const previous=previousToBranch(d,item.group);
  return branchCard(item.group,d,{editable:canEdit(),icon,renderStop:(s,i,list,preview)=>
   stopCard(s,i,list,preview,i?list[i-1]:previous)});
 });
 const theme=d.theme.replace(/（DAY\s*\d+）|^DAY\s*\d+\s*/ig,'').trim();
 const folded=active.length>0&&active.every(s=>collapsedStops.has(s.id));
 const navigation=active.map((s,i)=>`<button type="button" data-jump="${esc(s.id)}"><b>${s.timing?'弹性':esc(s.time)||'待定'}</b><span>${esc(s.title.replace(/（[^（）]+）$/,'')||s.title)}</span></button>`).join('');
 return `<div class="day-layout"><aside class="day-info">
  <div class="day-label">DAY ${String(selected+1).padStart(2,'0')} <span>${esc(weekday)}</span>
   ${active.length?'<button type="button" data-day-fold="'+(folded?'expand':'fold')+'">'+(folded?'展开全部':'精简浏览')+'</button>':''}</div>
  <div class="day-headline"><h2>${d.city.split('→').map(p=>'<span>'+esc(p.trim())+'</span>').join(' → ')}</h2></div>
  <div class="weather" aria-live="polite">查询天气…</div>
  ${theme&&theme!==d.city?`<p class="day-theme">${esc(theme)}</p>`:''}
  ${d.intro?`<p class="day-intro">${readable(d.intro)}</p>`:''}
  ${scheduleControls(d)}
  ${active.length?`<div class="day-meter"><span>已完成 ${done} / ${active.length} 站</span>
   <button type="button" data-route-overview>查看路线图 ↗</button></div>
  <progress value="${done}" max="${active.length}" aria-label="今日进度"></progress>`:''}
  ${canEdit()?estimateButton(estimatedPairs(active).length):''}
  ${d.stops.length?planningEntry(canEdit()&&d.stops.length>1):''}
  <nav class="stop-index" aria-label="跳转到地点">${navigation}</nav>
 </aside><section class="journey-list" aria-label="当日安排">
 ${d.demo?'<div class="demo-banner"><strong>分支行程交互演示</strong><br>以下为虚构示例，仅用于体验路线选择。</div>':''}
 ${rows.join('')||(canEdit()?'<div class="welcome-day"><h3>这一天想去哪儿？</h3><p>输入一个地点，或粘贴 Google 地图链接。</p><button type="button" class="planner-primary" data-first-stop>＋ 添加第一站</button></div>':empty('这一天还没有安排。'))}</section></div>`;
}
function dailyMap(day){
 const stops=activeStops(day);
 if(!day)return empty('旅行还没有安排。');
 const state=s=>s.progress??(s.status==='done'?'completed':'upcoming');
 const next=stops.find(s=>state(s)==='upcoming');
 const done=stops.filter(s=>state(s)==='completed').length;
 const entries=stops.map((s,i)=>{
  const href=navigationUrl(s);
  const status=s===next?'下一站':labels[state(s)];
  return (i?legRow(stops[i-1],s,{editable:canEdit()}):'')+`<div class="atlas-place${s===next?' atlas-next':''}">
   <button type="button" data-atlas-jump="${esc(s.id)}">
    <b>${i+1}</b>${placeThumb(s,staticMapKey,{city:day.city})}
    <span><small>${esc(visibleStopTime(s,day))} · ${esc(status)}</small>${esc(s.title)}<small data-distance></small></span>
   </button><div class="atlas-links"><button type="button" hidden data-map-pin aria-label="在地图查看第${i+1}站">看位置</button>${href?stopLink(href,'导航','navigate'):''}</div></div>`;
 });
 return `<div class="atlas-layout"><div class="atlas-side">
  <div class="atlas-title"><h2>${esc(day.city||'当日路线')}</h2><small>已完成 ${done} / ${stops.length} 站</small></div>
  <section class="atlas atlas-host" aria-label="当日路线与我的位置"></section>
  ${!stops.length?empty(day.stops.length?'请先在行程页选择出行方案。':'这一天还没有地点。'):next?`<div class="atlas-destination"><button type="button" class="atlas-focus" data-next-stop><b>下一站</b><span>${esc(next.title)}<small data-next-distance></small></span>↓</button>${stopLink(navigationUrl(next),'导航','navigate')}</div>`:
    `<p class="atlas-finish">${done===stops.length?'当天行程已完成':'已记录全部站点，'+(stops.length-done)+' 站未完成'}</p>`}
 </div><section class="atlas-list" aria-label="每日站点">${entries.join('')}</section></div>`;
}
const ticketLabels={flight:'机票',transport:'车票',hotel:'酒店',admission:'门票'};
function recordDetails(record){const author=participants.find(p=>p.id===record.ownerId);return `<p class="record-visibility">${ownsRecord(record,session.userId)?'我上传':esc(author?.displayName||author?.username||'同行者')+'上传'} · ${recordVisibilityLabel(record)}</p>${record.endDate?`<p>至 ${esc(record.endDate)}</p>`:''}${record.reference?`<p><strong>确认号</strong> <mark class="reading-key">${esc(record.reference)}</mark></p>`:''}${record.cost?`<p>${esc(record.cost)}</p>`:''}${record.notes?`<p>${readable(record.notes)}</p>`:''}<div class="stop-links">${record.location?link(mapUrl(record.location),'查看地点'):''}${link(record.url,'参考链接')}${attachment(record.attachment)}</div>`;}
function reservationCard(record){return `<article data-record-id="${esc(record.id)}" class="reservation booking-card ${record.used?'is-used':''}"><div class="reservation-top"><span>${esc(record.date)} ${esc(record.time)}</span><span class="badge">${record.used?'已使用':labels[record.status]}</span></div><small class="record-kind">${esc(labels[record.kind]||'预订')}</small><h3>${esc(record.title)}</h3>${recordDetails(record)}${canEdit()&&ownsRecord(record,session.userId)?`<button type="button" class="used-action ${record.used?'used-action-restore':''}" data-booking-used="${esc(record.id)}" data-used="${record.used?'false':'true'}">${record.used?'恢复待使用':'✓ 标记已使用'}</button>`:''}</article>`;}
function ticketCard(record){return `<article data-record-id="${esc(record.id)}" class="reservation ticket-record"><div class="ticket-record-head"><span>${esc(ticketLabels[record.kind]||'票券')}</span><span class="badge">${esc(labels[record.status])}</span></div><div class="reservation-top"><span>${esc(record.date)} ${esc(record.time)}</span></div><h3>${esc(record.title)}</h3>${recordDetails(record)}</article>`;}
function recordFilters(){return `<div class="record-filters" aria-label="资料筛选"><button data-record-filter="all" aria-pressed="${recordFilter==='all'}">全部可见</button><button data-record-filter="mine" aria-pressed="${recordFilter==='mine'}">我上传的</button></div>`;}
const filteredRecords=key=>trip[key].filter(record=>recordFilter!=='mine'||ownsRecord(record,session.userId));
content.addEventListener('click',event=>{const button=event.target.closest('[data-record-filter]');if(!button)return;recordFilter=button.dataset.recordFilter;render();});
function revealResult(target){
 if(!target)return;
 for(let node=target;node;node=node.parentElement){
  if(node.tagName==='DETAILS')node.open=true;
  if(node.matches('.other-routes[hidden]')){
   node.closest('[data-branch-card]').querySelector('[data-route-toggle]')?.click();
  }
 }
 target.scrollIntoView({block:target.offsetHeight>innerHeight*.65?'start':'center'});
 target.classList.add('search-arrival');
 target.tabIndex=-1;
 target.focus({preventScroll:true});
 setTimeout(()=>target.classList.remove('search-arrival'),2000);
}

function jumpToResult(row){
 if(row.section==='bookings'||row.section==='tickets'){
  view=row.section;
  recordFilter='all';
  render();
  revealResult(content.querySelector('[data-record-id="'+row.id+'"]'));
  return;
 }
 const day=trip.days[row.dayIndex];
 if(!day)return;
 if(view!=='itinerary'||selected!==row.dayIndex){
  selected=row.dayIndex;
  view='itinerary';
  collapsedStops.delete(row.id);
  render();
 }
 const card=row.group?content.querySelector('[data-branch-card="'+row.id+'"]'):document.getElementById('stop-'+row.id);
 if(!row.group)card?.querySelector('[data-toggle-stop][aria-expanded="false"]')?.click();
 const item=row.prep&&card?.querySelector('[data-preparation="'+row.prep+'"]');
 revealResult(item?.closest('.preparation-entry')||card);
}
const finder=createTripFinder({
 button:document.querySelector('.trip-find-trigger'),getTrip:()=>!document.querySelector('.trip-find-trigger').hidden&&trip,onChoose:jumpToResult
});
document.querySelector('.stats').addEventListener('click',event=>{
 if(event.target.closest('.pending-stat'))finder.open('pending');
});
function jumpToStop(id){
 jumpToResult({section:'days',dayIndex:selected,id});
}
const overview=createDayView(jumpToStop);
let releaseMap;
function disposeMap(){releaseMap?.();releaseMap=null;}
function render(){disposeMap();if(view!=='chat')chat.hide();const d=trip.days[selected];renderStats();overview.render(view==='itinerary'?d:null,selected);document.querySelector('.days').hidden=!['itinerary','map'].includes(view);
 document.querySelector('.days').innerHTML=trip.days.map((d,i)=>`<button class="day ${i===selected?'active':''}" data-day="${i}" aria-pressed="${i===selected}"><strong>${d.demo?'演示日':d.date?dateLabel(d.date):'第 '+(i+1)+' 天'}</strong><span>${esc(d.city.split('→').at(-1).split('（')[0].trim())}</span></button>`).join('');
 const strip=document.querySelector('.days');
 const current=strip.querySelector('.active');
 if(current&&!strip.hidden){
  const offset=current.getBoundingClientRect().left-strip.getBoundingClientRect().left;
  if(offset<0||offset+current.offsetWidth>strip.clientWidth)strip.scrollLeft+=offset-(strip.clientWidth-current.offsetWidth)/2;
 }
 document.querySelector('.bottom-nav').innerHTML=tabs.filter(([id])=>id!=='chat'||canEdit()).map(([id,img,label])=>`<button data-view="${id}" ${id===view?'aria-current="page"':''}>${icon(img)}<span>${label}</span></button>`).join('');
 if(view==='itinerary'){if(!d){content.innerHTML=planningEntry()+empty('旅行还没有安排。');return;}const weekday=d.date?new Date(d.date+'T12:00:00').toLocaleDateString('zh-CN',{weekday:'long'}):'日期待定';
  content.innerHTML=itinerary(d,weekday);
  void showWeather(content.querySelector('.weather'),tripId,d);
  if(canEdit()&&timelineItems(d).length>1){
   for(const thumb of content.querySelectorAll('.journey-list > .journey-card > .journey-top > .place-thumb')){
    thumb.dataset.sortStop='';
    thumb.title='按住图片上下拖动，松开后预览顺序';
   }
  }
 }
 if(view==='map'){
  content.innerHTML=dailyMap(d);
  const atlas=content.querySelector('.atlas');
  if(atlas)releaseMap=mountAtlas(atlas,d);
 }
 if(view==='bookings'){const records=filteredRecords('bookings').sort(compareBookingTime),active=records.filter(b=>!b.used),used=records.filter(b=>b.used);content.innerHTML=heading('预订','餐厅、参观与服务')+`<p class="intro">只展示你有权查看的资料；个人资料不会随行程自动分享。已使用的记录可展开查看。</p>`+recordFilters()+(active.length?`<div class="reservation-grid">${active.map(reservationCard).join('')}</div>`:used.length?'<p class="muted">当前预订均已使用。</p>':empty('还没有预订记录。'))+(used.length?`<details class="used-bookings"><summary>已核销 / 已使用 · ${used.length} 项 <span>点击展开</span></summary><div class="reservation-grid">${used.map(reservationCard).join('')}</div></details>`:'');}
 if(view==='tickets')content.innerHTML=heading('票券','出行与入场凭证')+`<p class="intro">只展示你自己的资料和同行者授权给你的机票、酒店等凭证。</p>`+recordFilters()+(filteredRecords('tickets').length?`<div class="reservation-grid">${filteredRecords('tickets').map(ticketCard).join('')}</div>`:empty('还没有票券或确认单。'));
 if(view==='chat')void chat.show();
}
const newTripButton='<button type="button" data-new-trip>新建行程</button>';
const planningEntry=(sortable=false)=>'<div class="plan-entry">'+(canEdit()?'<button type="button" class="planner-primary" data-open-planner>调整行程</button>':'')+(sortable?'<button type="button" data-open-sort>拖动排序</button>':'')+newTripButton+(permission==='owner'?'<button type="button" data-publish-guide>发布攻略</button>':'')+'</div>';
const editorContext=()=>({id:tripId,trip,revision,dayIndex:selected,csrf:session.csrf});
const planner=createPlanner({getContext:editorContext,getMapKey:()=>staticMapKey,onSaved:(id,result,dayId)=>{
 if(tripId!==id||result.revision<revision)return;
 trip=result.trip;revision=result.revision;
 selected=Math.max(0,trip.days.findIndex(day=>day.id===dayId));
 document.querySelector('.trip-date').textContent=tripDate(trip.startDate,trip.endDate);
 render();
}});
wireSort(content,{
 start(event){
  const grip=event.target.closest('[data-sort-stop]');
  if(!grip||event.pointerType!=='mouse'||!canEdit())return;
  const row=grip.closest('.journey-card');
  return {row,rows:[...row.parentElement.querySelectorAll(':scope > article')],scroll:document.scrollingElement};
 },
 drop:({from,to})=>planner.openSort({from,to})
});
const templateShare=createTemplateShare(editorContext);
const tripStarter=createTripStarter(()=>session.csrf,id=>{location.href=tripPath(id)+'?plan=1';});
content.addEventListener('click',event=>{
 if(event.target.closest('[data-route-overview]'))overview.open();
 if(event.target.closest('[data-next-stop]')){
  const target=content.querySelector('.atlas-next button');
  target?.focus({preventScroll:true});target?.scrollIntoView({block:'center'});
 }
 const destinationButton=event.target.closest('[data-atlas-jump]');
 if(destinationButton){
  jumpToStop(destinationButton.dataset.atlasJump);
  return;
 }
 const fold=event.target.closest('[data-day-fold]');
 if(fold){
  for(const stop of activeStops(trip.days[selected])){
   if(fold.dataset.dayFold==='expand')collapsedStops.delete(stop.id);
   else collapsedStops.add(stop.id);
  }
  render();
  return;
 }
 const edit=event.target.closest('[data-edit-leg]');
 if(edit&&canEdit())planner.open(edit.dataset.editLeg);
 if(event.target.closest('[data-estimate-day]')&&canEdit())planner.open(null,true);
 const jump=event.target.closest('[data-jump]');
 if(jump)jumpToStop(jump.dataset.jump);
 if(event.target.closest('[data-open-sort]')&&canEdit())planner.openSort();
 if(event.target.closest('[data-first-stop]')&&canEdit())planner.firstStop();
 if(event.target.closest('[data-open-planner]')&&canEdit())planner.open();
 if(event.target.closest('[data-retry-trip]'))location.reload();
 if(event.target.closest('[data-publish-guide]')&&permission==='owner')location.href='/discover?publish='+encodeURIComponent(tripId);
 if(event.target.closest('[data-open-template]')&&permission==='owner')void templateShare.open();
 if(event.target.closest('[data-new-trip]')&&session)tripStarter.open();
});
content.addEventListener('error',restoreThumbnail,true);
const chat=createChatUI(content,{getTripId:()=>tripId,getUserId:()=>session.userId||session.username,getCsrf:()=>session.csrf,onTripChanged:async id=>{if(id!==tripId)return;const request=tripRequest,result=await api('/api/trips/'+id);if(request!==tripRequest||id!==tripId||result.revision<revision)return;trip=result.trip;revision=result.revision;for(const stop of trip.days.flatMap(day=>day.stops))if(['completed','incomplete'].includes(stop.progress))collapsedStops.add(stop.id);if(view==='chat')renderStats();else render();}});
content.addEventListener('click',event=>{const button=event.target.closest('[data-route-toggle]');if(!button)return;const panel=button.closest('[data-branch-card]')?.querySelector('.other-routes');if(!panel)return;const expanded=panel.hidden;panel.hidden=!expanded;button.setAttribute('aria-expanded',String(expanded));button.textContent=expanded?'收起方案':canEdit()?'切换方案':'比较方案';});
content.addEventListener('click',async event=>{const button=event.target.closest('[data-route-group]');if(!button||branchSaving||!canEdit())return;branchSaving=true;const request=tripRequest,id=tripId;button.disabled=true;button.textContent='正在保存选择…';try{const result=await api('/api/trips/'+id+'/route-groups/'+button.dataset.routeGroup,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({optionId:button.dataset.routeOption,revision})});if(request!==tripRequest||result.revision<revision)return;trip=result.trip;revision=result.revision;render();const card=content.querySelector('[data-branch-card="'+button.dataset.routeGroup+'"]');card?.querySelector('.branch-heading')?.scrollIntoView({block:'nearest'});card?.querySelector('[data-route-toggle]')?.focus({preventScroll:true});}catch(error){if(request===tripRequest){if(error.status===409){const result=await api('/api/trips/'+id);if(request!==tripRequest||result.revision<revision)return;trip=result.trip;revision=result.revision;}render();alert(error.message);}}finally{branchSaving=false;}});
const sharing=createSharingUI({openTemplate:()=>templateShare.open(),getTripId:()=>tripId,getTripTitle:()=>trip.title,getCsrf:()=>session.csrf});
document.querySelector('.days').addEventListener('click',e=>{const b=e.target.closest('[data-day]');if(!b)return;const wasScrolled=document.querySelector('.days').getBoundingClientRect().top<=1;selected=Number(b.dataset.day);render();if(wasScrolled)content.scrollIntoView({block:'start'});const active=document.querySelector(`[data-day="${selected}"]`);active.focus({preventScroll:true});active.scrollIntoView({block:'nearest',inline:'center'});});
document.querySelector('.bottom-nav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;view=b.dataset.view;render();content.focus({preventScroll:true});content.scrollIntoView({block:'start'});});
// A partial reply cannot vouch for intervening edits from another person or tab.
async function applyTripChange(request,result,apply){
 if(request!==tripRequest||result.revision<revision)return;
 if(result.revision>revision+1){
  try{
   const latest=await api('/api/trips/'+tripId);
   if(request!==tripRequest||latest.revision<revision)return;
   if(latest.permission!==permission){await loadTrip(tripId);return;}
   const dayId=trip.days[selected]?.id;
   trip=latest.trip;
   revision=latest.revision;
   selected=Math.max(0,trip.days.findIndex(day=>day.id===dayId));
   updateTripHeader();
  }catch(error){
   if(request!==tripRequest)return;
   if([403,404].includes(error.status)){unavailable('无法查看旅行');return;}
   // Retain the old revision so a subsequent full save will detect a conflict.
   apply();
   alert('本次操作已保存，暂时无法同步其他修改。请刷新后再编辑。');
  }
 }else{
  apply();
  revision=result.revision;
 }
 if(view==='chat')renderStats();else render();
}
function updateTripHeader(){
 applyTripTheme(trip);
 document.title=trip.title+' · 旅行手册';
 document.querySelector('.hero-title').innerHTML=destination();
 document.querySelector('.trip-date').textContent=tripDate(trip.startDate,trip.endDate);
 document.querySelector('#trip-notice').textContent=trip.notice;
}
function patchTrip(path,data){
 return api('/api/trips/'+tripId+'/'+path,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(data)});
}
content.addEventListener('change',async e=>{
 const progress=e.target.closest('[data-stop-progress]');
 const input=e.target.closest('[data-preparation]');
 const control=progress||input;
 if(!control||!canEdit())return;
 const request=tripRequest;
 control.disabled=true;
 try{
  if(progress){
   const id=progress.dataset.stopProgress;
   const result=await patchTrip('stops/'+id+'/progress',{progress:progress.value});
   if(request===tripRequest&&result.revision>=revision)collapsedStops.add(id);
   await applyTripChange(request,result,()=>{
    const stop=trip.days.flatMap(d=>d.stops).find(s=>s.id===id);
    if(stop){
     stop.progress=result.progress;
     stop.progressUpdatedAt=result.progressUpdatedAt;
     stop.progressUpdatedBy=result.progressUpdatedBy;
    }
   });
  }else{
   const {prepGroup,stop,preparation}=input.dataset;
   const parent=prepGroup?'route-groups/'+prepGroup:'stops/'+stop;
   const result=await patchTrip(parent+'/preparations/'+preparation,{done:input.checked});
   await applyTripChange(request,result,()=>{
    const target=trip.days.flatMap(d=>prepGroup?d.routeGroups||[]:d.stops).find(s=>s.id===(prepGroup||stop));
    const item=target?.preparations?.find(p=>p.id===preparation);
    if(item)item.done=result.done;
   });
  }
 }catch(error){
  if(request!==tripRequest)return;
  if(progress)progress.value=trip.days.flatMap(d=>d.stops).find(s=>s.id===progress.dataset.stopProgress)?.progress||'upcoming';
  else input.checked=!input.checked;
  alert(error.message);
 }finally{control.disabled=false;}
});
content.addEventListener('click',e=>{
 const button=e.target.closest('[data-toggle-stop]');
 if(!button)return;
 const id=button.dataset.toggleStop,card=button.closest('.journey-card');
 const folded=button.getAttribute('aria-expanded')==='true';
 if(folded)collapsedStops.add(id);else collapsedStops.delete(id);
 button.setAttribute('aria-expanded',String(!folded));
 button.querySelector('span').textContent=button.title=folded?'展开详情':'收起';
 card.querySelector('.journey-body').hidden=folded;
 const summary=card.querySelector('.journey-summary');
 if(summary)summary.hidden=folded;
 const footer=card.querySelector('.card-footer');
 if(footer)footer.hidden=folded;
 if(folded&&card.getBoundingClientRect().top<0)card.scrollIntoView({block:'start'});
 const toggle=content.querySelector('[data-day-fold]');
 if(toggle){
  const compact=activeStops(trip.days[selected]).every(s=>collapsedStops.has(s.id));
  toggle.dataset.dayFold=compact?'expand':'fold';
  toggle.textContent=compact?'展开全部':'精简浏览';
 }});
content.addEventListener('click',async e=>{
 const button=e.target.closest('[data-booking-used]');
 if(!button)return;
 const request=tripRequest,id=button.dataset.bookingUsed;
 button.disabled=true;
 try{
  const result=await patchTrip('bookings/'+id+'/used',{used:button.dataset.used==='true'});
  await applyTripChange(request,result,()=>{
   const booking=trip.bookings.find(b=>b.id===id);
   if(booking)booking.used=result.used;
  });
 }catch(error){if(request===tripRequest)alert(error.message);}
 finally{button.disabled=false;}
});
wireAttachmentPreview();
wirePhotos(content,editorContext,(ctx,result,stopId)=>{
 if(ctx.id!==tripId||result.revision<revision)return;
 trip=result.trip;revision=result.revision;
 if(view!=='itinerary')return;
 render();
 if(ctx.dayIndex!==selected)return;
 const toggle=document.getElementById('stop-'+stopId)?.querySelector('[data-lens-toggle]');
 if(toggle){toggle.click();toggle.focus({preventScroll:true});toggle.scrollIntoView({block:'center'});}
});
async function loadTrip(id,historyMode='replace'){finder.close();document.querySelector('.trip-find-trigger').hidden=true;disposeMap();document.body.classList.remove('no-trip');overview.render(null);const request=++tripRequest;chat.hide();sharing.close();document.querySelector('#share-trip-button').hidden=true;document.querySelector('.hero-edit-button').hidden=true;document.querySelector('[data-manage-trip]').hidden=true;document.querySelector('.bottom-nav').textContent='';document.querySelector('.days').textContent='';content.innerHTML='<div class="empty-state" role="status">正在打开旅行…</div>';try{const [result,members]=await Promise.all([api('/api/trips/'+id),api('/api/trips/'+id+'/participants')]);if(request!==tripRequest)return;participants=members.participants;document.querySelector('.trip-find-trigger').hidden=false;recordFilter='all';trip=result.trip;revision=result.revision;tripId=id;permission=result.permission;const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-'),todayIndex=trip.days.findIndex(day=>day.date===today);selected=todayIndex>=0?todayIndex:0;collapsedStops=new Set(trip.days.flatMap(day=>day.stops).filter(stop=>['completed','incomplete'].includes(stop.progress)).map(stop=>stop.id));if(!canEdit()&&view==='chat')view='itinerary';document.querySelector('#share-trip-button').hidden=permission!=='owner';if(permission==='owner')void sharing.check(id);document.querySelector('.hero-edit-button').hidden=false;document.querySelector('.hero-edit-button').textContent=canEdit()?'编辑旅行':'我的旅行';document.querySelector('.hero-edit-button').href=canEdit()?'/admin?trip='+encodeURIComponent(id):'/admin';document.querySelector('[data-manage-trip]').hidden=!canEdit();document.querySelector('[data-manage-trip]').href='/admin?trip='+encodeURIComponent(id);updateTripHeader();document.querySelector('#public-trip-selector').disabled=false;document.querySelector('#public-trip-selector').value=id;history[historyMode+'State'](null,'',tripPath(id));try{localStorage.setItem('trip-last:'+session.userId,id);}catch{}render();}catch(error){if(request===tripRequest)unavailable(error.status===404||error.status===403?'无法查看旅行':'暂时无法打开旅行');}}
function unavailable(message){
 finder.close();document.querySelector('.trip-find-trigger').hidden=true;
 disposeMap();overview.render(null);tripRequest++;chat.hide();sharing.close();trip=null;tripId=null;permission='view';
 applyTripTheme();document.title='我的旅行 · 贝克旅行';document.body.classList.add('no-trip');
 const picker=document.querySelector('#public-trip-selector');
 picker.selectedIndex=-1;picker.disabled=!picker.options.length;
 document.querySelector('#share-trip-button').hidden=true;
 const manage=document.querySelector('.hero-edit-button');
 manage.hidden=false;manage.textContent='我的旅行';manage.href='/admin';
 document.querySelector('[data-manage-trip]').hidden=true;
 for(const selector of ['.trip-date','#trip-notice','.stats','.bottom-nav','.days'])document.querySelector(selector).textContent='';
 const offline=message==='暂时无法打开旅行',denied=message==='无法查看旅行';
 document.querySelector('.hero-title').textContent=offline?'连接暂时中断':denied?'无法查看旅行':'第一站，想去哪儿？';
 const username=session?.username;
 const guidance=denied?'请确认登录账号，或请行程创建者在「分享旅行」中为你开通权限。':'请同行者在「分享旅行」中选择你的登录用户名。获得权限后，重新打开对方发来的链接。';
 content.innerHTML=`<section class="welcome">
   ${offline?'<h2>行程暂时没有加载成功</h2><button type="button" class="planner-primary" data-retry-trip>重新加载</button>':
    `<h2>${denied?'这趟旅行尚未向你开放':'开始规划自己的旅行'}</h2>
     ${denied?'':'<p>先填目的地，时间和路线都可以以后再定。</p><button type="button" class="planner-primary" data-new-trip>＋ 新建行程</button>'}
     <div class="welcome-invite">${denied?'':'<h3>朋友已经有行程了？</h3>'}
      <p>${guidance}</p>${username?'<span>我的用户名 <strong>@'+esc(username)+'</strong></span>':''}
     </div>${denied?newTripButton:''}`}
  </section>`;
}
function tripOptions(trips){
 const names=trips.map(t=>destinationText(t.cityTo)||t.title);
 const labels=trips.map((t,i)=>names.indexOf(names[i])===names.lastIndexOf(names[i])?names[i]:
  [names[i],t.startDate||'日期待定',t.permission==='owner'?'我的':'共享'].join(' · '));
 return trips.map((t,i)=>{
  const label=labels[i],matches=labels.filter(s=>s===label);
  const suffix=matches.length>1?'（'+labels.slice(0,i+1).filter(s=>s===label).length+'）':'';
  return `<option value="${esc(t.id)}">${esc(label+suffix)}</option>`;
 }).join('');
}
async function updateFx(){const panel=document.querySelector('#fx-rate');try{const rate=await api('/api/fx');panel.innerHTML=rate.per100JpyCny?`<span>100 日元 <strong>≈ ¥${Number(rate.per100JpyCny).toFixed(2)}</strong></span><small>${rate.stale?'最近可用':'参考'}汇率 · ${esc(rate.asOf)} · <a href="${esc(rate.sourceUrl)}" target="_blank" rel="noopener noreferrer">欧洲中央银行</a></small>`:'<span>日元汇率暂不可用</span>';}catch{panel.innerHTML='<span>日元汇率暂不可用</span>';}}
document.querySelector('#public-trip-selector').addEventListener('change',async e=>{try{await loadTrip(e.target.value,'push');}catch(error){content.textContent=error.message;}});
window.addEventListener('popstate',async()=>{const requested=tripIdFromPath(location.pathname);if(requested){try{await loadTrip(requested);}catch{unavailable('无法查看旅行');}}});
document.querySelector('#account-logout').addEventListener('click',async e=>{const button=e.currentTarget;button.disabled=true;try{await api('/api/logout',{method:'POST',headers:{'X-CSRF-Token':session.csrf}});chat.hide();location.replace('/login');}catch(error){button.disabled=false;alert(error.message);}});
createAccountUI({button:document.querySelector('#account-settings'),getSession:()=>session,onChanged:user=>{session={...session,displayName:user.displayName};document.querySelector('#account-name').textContent=user.displayName;}});
try{session=await requireSession();document.querySelector('#account-name').textContent=session.displayName||session.username||'管理员';document.querySelector('.account-bar').hidden=false;const [listing,display]=await Promise.all([api('/api/trips'),api('/api/place-display').catch(()=>({}))]);staticMapKey=display.staticMapKey||'';const selector=document.querySelector('#public-trip-selector');selector.innerHTML=tripOptions(listing.trips);const requested=tripIdFromPath(location.pathname)||new URLSearchParams(location.search).get('trip');if(requested&&!listing.trips.some(t=>t.id===requested))unavailable('无法查看旅行');else if(listing.trips.length){let remembered;try{remembered=localStorage.getItem('trip-last:'+session.userId);}catch{}await loadTrip(requested||(listing.trips.some(t=>t.id===remembered)?remembered:listing.activeTripId)||listing.trips[0].id);}else{selector.disabled=true;unavailable('暂无共享旅行');}if(openPlannerAfterLoad&&trip&&canEdit()){
  if(trip.days.length&&!trip.days.some(d=>d.stops.length))planner.firstStop();
  else planner.open();
 }
 if(openShareAfterLoad&&permission==='owner')document.querySelector('#share-trip-button').click();
 if(listing.trips.length){void updateFx();setInterval(updateFx,6*3600*1000);}}catch(e){content.textContent=e.message;}

import {readable,linkName,isResourceBucket,stopResourceRows,automaticStopMap} from './reading.js';
import {googlePlaceLink} from './place-links.js';
import {api,requireSession,compareBookingTime,esc,showsResource,labels,mapUrl,safeUrl,tripPath,tripIdFromPath} from './shared.js';
import {wireAttachmentPreview} from './preview.js';
import {shouldShowStopMap} from './map-visibility.js';
import {pendingPreparationCount,preparationList} from './preparations.js';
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
import {photoStrip,wirePhotos} from './lens.js';
import {wireSort} from './sort.js';
import {createTemplateShare} from './template-copy.js';
applyTripTheme();
const paths={
 navigate:'M21 3 3 10l8 3 3 8 7-18Z',
 reference:'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.4',
 calendar:'M5 3v4m14-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2Zm2 9h2m4 0h2m-8 4h2m4 0h2',plane:'m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2',ticket:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm12 0v3m0 3v2m0 3v3',walk:'M7 5h10a4 4 0 0 1 0 8H7a4 4 0 0 0 0 8h10M7 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm10 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6',map:'m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3V5Zm6-3v17m6-14v17',hotel:'M3 21V7h18v14M7 7V3h10v4M8 11h1m6 0h1m-8 4h1m6 0h1m-6 6v-3h4v3',museum:'m2 8 10-6 10 6H2Zm3 3v8m7-8v8m7-8v8M2 22h20',arrow:'M7 17 17 7M7 7h10v10',check:'m5 12 4 4L19 6M3 3h18v18H3z',chat:'M4 4h16v12H9l-5 4V4Zm4 5h8m-8 3h5'};
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.walk}"/></svg>`;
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
function renderStats(){document.querySelector('.stats').innerHTML=`<span>${icon('calendar')}${trip.days.length} 天行程</span><span>${icon('walk')}${esc(trip.travelers)}</span><span class="pending-stat">${icon('check')}${pendingPreparationCount(trip)} 项待办</span>`;}
function tipText(value){return String(value||'').split(/\n+/).map(line=>line.trim()).filter(Boolean).map(line=>{const match=/^([^：:\d]{1,12})[:：]\s*/.exec(line);return `<p>${match?`<strong>${esc(match[1])}：</strong>${readable(line.slice(match[0].length))}`:readable(line)}</p>`;}).join('');}
const titleHtml=value=>esc(value).replace(/(（[^（）\n]{1,7}）|商店|酒店|车站|餐厅|商场|美术馆|博物馆|咖啡馆|书店|公园|教堂|会场|机场|码头)/g,'<span class="keep-together">$1</span>');
function shopList(shops,showMap){return shops?.length?`<section class="shop-section"><strong>逛店顺序</strong><ul class="shop-list">${shops.map(shop=>{const name=String(shop.name||''),cut=name.lastIndexOf(' '),characters=[...name],splitChinese=cut<0&&/\p{Script=Han}/u.test(name)&&characters.length>4,lead=cut>0?name.slice(0,cut+1):splitChinese?characters.slice(0,-4).join(''):'',tail=cut>0?name.slice(cut+1):splitChinese?characters.slice(-4).join(''):name;return `<li>${placeThumb(shop,staticMapKey,{photos:false})}<div class="shop-copy"><div class="shop-heading">${shop.tag?`<span class="shop-tag">${esc(shop.tag)}</span>`:''}<span class="shop-name">${esc(lead)}<span class="shop-tail">${esc(tail)}${showMap&&shop.location?`<a class="shop-map" href="${esc(mapUrl(shop.location))}" target="_blank" rel="noopener noreferrer" aria-label="导航到 ${esc(shop.name)}" title="导航到 ${esc(shop.name)}">${icon('map')}</a>`:''}</span></span></div>${shop.detail?`<p>${readable(shop.detail)}</p>`:''}</div></li>`;}).join('')}</ul></section>`:'';}
function stopLink(url,label,symbol){
 const href=safeUrl(url);
 return href?`<a class="card-action" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${icon(symbol)}${esc(label)}</a>`:'';
}
function extensionBody(value,stop){
 const lines=String(value||'').split('\n');
 let place='',mapCount=0;
 const actions=[],text=[];
 for(const line of lines){
  const field=/^(导航点|地图链接|参考链接)[：:]\s*(.+)$/.exec(line);
  if(field?.[1]==='导航点'){place=field[2];text.push(line);continue;}
  const url=field?.[1]==='地图链接'?googlePlaceLink(field[2]):safeUrl(field?.[2]||line);
  if(url&&(field||/^https?:\/\//.test(line))){
   const map=field?.[1]==='地图链接'||!!googlePlaceLink(url);
   if(!showsResource(stop,map?'map':'reference'))continue;
   if(map)mapCount++;
   actions.push(stopLink(url,linkName(url,map,place)+(map?' · 导航':' · 参考'),map?'navigate':'reference'));
  }else text.push(line);
 }
 if(place&&!mapCount&&showsResource(stop,'map'))actions.unshift(stopLink(mapUrl(place),place+' · 导航','navigate'));
 return (text.some(Boolean)?'<p class="extension-copy">'+readable(text.join('\n'))+'</p>':'')+
  (actions.length?'<div class="extension-actions">'+actions.join('')+'</div>':'');
}
const groupViews=new Map();
function groupPanel(stop,groups){
 if(!groups.length)return '';
 const chosen=groups.some(g=>g.id===groupViews.get(stop.id))?groupViews.get(stop.id):groups[0].id;
 const tabs=groups.map(g=>`<button type="button" data-view-group="${esc(g.id)}" aria-pressed="${g.id===chosen}">${esc(g.title.slice(5))}</button>`).join('');
 return `<section class="parallel-view" data-parallel="${esc(stop.id)}"><strong>同时段分组</strong><div class="parallel-tabs">${tabs}</div>${groups.map(g=>`<div data-group-body="${esc(g.id)}" ${g.id===chosen?'':'hidden'}>${extensionBody(g.body,stop)}</div>`).join('')}</section>`;
}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-view-group]');
 if(!button)return;
 const section=button.closest('[data-parallel]'),id=button.dataset.viewGroup;
 groupViews.set(section.dataset.parallel,id);
 for(const tab of section.querySelectorAll('[data-view-group]'))tab.setAttribute('aria-pressed',String(tab===button));
 for(const body of section.querySelectorAll('[data-group-body]'))body.hidden=body.dataset.groupBody!==id;
});
function resources(stop,key,showAutomatic=false){
 if(!showsResource(stop,key))return '';
 const map=key==='map',title=map?'地图导航':'参考链接',rows=stopResourceRows(stop,key);
 if(map&&!rows.length&&showAutomatic){
  const url=automaticStopMap(stop);if(url)rows.push({url,title:linkName(url,true,stop.title)});
 }
 const links=rows.map(row=>stopLink(row.url,row.title+(rows.length===1?' · '+title:''),map?'navigate':'reference')).join('');
 return rows.length<=1?links:`<details class="resource-menu"><summary class="card-action">${title} · ${rows.length}</summary><div class="resource-options">${links}</div></details>`;
}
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
function stopCard(s,index,stops,preview=false,previous=stops[index-1]){
 const progress=s.progress??(s.status==='done'?'completed':'upcoming');
 const updated=s.progressUpdatedAt?new Date(s.progressUpdatedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
 const editable=canEdit()&&!preview;
 const folded=collapsedStops.has(s.id)&&!preview;
 const map=resources(s,'map',s.layout==='area'?!!s.location:shouldShowStopMap(stops,index));
 const reference=resources(s,'reference');
 const summary=s.layout!=='area'&&s.description?s.description:'';
 const tips=s.tips||s.cost?`<aside class="card-note">${icon('info')}<div>${s.extensions?.some(e=>e.title==='原稿提醒')?'<small>MiMo 提炼</small>':''}${tipText(s.tips)}${s.cost?`<p><strong>参考价：</strong>${esc(s.cost)}</p>`:''}</div></aside>`:'';
 const checklist=preparationList(s.preparations,{stopId:s.id,editable});
 const {gallery='',action=''}=photoStrip(s,editable);
 const extensions=groupPanel(s,(s.extensions||[]).filter(e=>e.title.startsWith('同行分组｜')))+(s.extensions||[]).filter(e=>!isResourceBucket(e.title)&&!e.title.startsWith('同行分组｜')).map(ext=>`<details class="plan-b"><summary>${esc(ext.title)}</summary>${extensionBody(ext.body,s)}</details>`).join('');
 const actions=map+reference+action;
 const brief=summary&&!summary.includes('\n')&&Array.from(summary).length<=36;
 const summaryLine=summary?`<p class="journey-summary" id="summary-${esc(s.id)}" ${folded?'hidden':''}>${readable(summary)}</p>`:'';
 const detail=`${brief?'':summaryLine}
  ${shopList(s.shops,showsResource(s,'map'))}${tips}${checklist}${gallery}${extensions}
  ${s.alternative?`<details class="plan-b"><summary>其他提示</summary><p>${esc(s.alternative)}</p></details>`:''}
  ${s.source?`<small class="source">${esc(s.source)}</small>`:''}`.trim();
 const control=editable?`<select class="journey-status" data-stop-progress="${esc(s.id)}" aria-label="${esc(s.title)}的行程进度">${['upcoming','completed','incomplete'].map(value=>`<option value="${value}" ${value===progress?'selected':''}>${labels[value]}</option>`).join('')}</select>`:
  `<span class="journey-status">${preview?'备选':labels[progress]}</span>`;
 const time=visibleStopTime(s,trip.days[selected]);
 const tag=s.status==='confirmed'||(!preview&&s.status==='optional')?labels[s.status]:'';
 const hasDetails=brief||detail||actions;
 const foldLabel=folded?'展开详情':'收起';
 const foldButton=hasDetails?`<button type="button" class="journey-fold" data-toggle-stop="${esc(s.id)}" aria-expanded="${!folded}" aria-controls="body-${esc(s.id)}${brief?' summary-'+esc(s.id):''}" title="${foldLabel}"><span>${foldLabel}</span></button>`:'';
 return legRow(previous,s,{editable,first:!previous})+`<article class="journey-card progress-${progress}" id="stop-${esc(s.id)}">
  <div class="journey-top">
   ${placeThumb(s,staticMapKey,{city:trip.days[selected].city})}
   <div class="journey-name">
    <div class="journey-meta"><strong ${s.timing?`data-schedule-time="${esc(s.id)}"`:''}>${esc(time)}</strong>${control}${foldButton}</div>
    <h3>${titleHtml(s.title)}</h3>
    ${brief?summaryLine:''}
    ${tag||updated?`<small>${esc([tag,updated?'更新于 '+updated+(s.progressUpdatedBy==='ai'?' · AI':''):''].filter(Boolean).join(' · '))}</small>`:''}
   </div>
  </div>
  ${hasDetails?`<div class="journey-body" id="body-${esc(s.id)}" ${folded?'hidden':''}>${detail}</div>`:''}
  ${actions?`<div class="card-footer" ${folded?'hidden':''}>${actions}</div>`:''}
 </article>`;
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
  <div class="day-meter"><span>已完成 ${done} / ${active.length} 站</span>
   ${active.length?'<button type="button" data-route-overview>查看路线图 ↗</button>':''}</div>
  <progress value="${done}" max="${active.length||1}" aria-label="今日进度"></progress>
  ${canEdit()?estimateButton(estimatedPairs(active).length):''}
  ${planningEntry(canEdit()&&d.stops.length>1)}
  <nav class="stop-index" aria-label="跳转到地点">${navigation}</nav>
 </aside><section class="journey-list" aria-label="当日安排">
 ${d.demo?'<div class="demo-banner"><strong>分支行程交互演示</strong><br>以下为虚构示例，仅用于体验路线选择。</div>':''}
 ${rows.join('')||(canEdit()?'<div class="welcome-day"><h3>这一天想去哪儿？</h3><p>输入一个地点，或粘贴 Google 地图链接。</p><button type="button" class="planner-primary" data-first-stop>＋ 添加第一站</button></div>':empty('这一天还没有安排。'))}</section></div>`;
}
function previousToBranch(day,group){
 const ids=new Set(group.options.flatMap(option=>option.stopIds));
 const start=day.stops.findIndex(s=>ids.has(s.id));
 return activeStops(day).filter(s=>day.stops.indexOf(s)<start).at(-1);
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
function reservationCard(record){return `<article class="reservation booking-card ${record.used?'is-used':''}"><div class="reservation-top"><span>${esc(record.date)} ${esc(record.time)}</span><span class="badge">${record.used?'已使用':labels[record.status]}</span></div><small class="record-kind">${esc(labels[record.kind]||'预订')}</small><h3>${esc(record.title)}</h3>${recordDetails(record)}${canEdit()&&ownsRecord(record,session.userId)?`<button type="button" class="used-action ${record.used?'used-action-restore':''}" data-booking-used="${esc(record.id)}" data-used="${record.used?'false':'true'}">${record.used?'恢复待使用':'✓ 标记已使用'}</button>`:''}</article>`;}
function ticketCard(record){return `<article class="reservation ticket-record"><div class="ticket-record-head"><span>${esc(ticketLabels[record.kind]||'票券')}</span><span class="badge">${esc(labels[record.status])}</span></div><div class="reservation-top"><span>${esc(record.date)} ${esc(record.time)}</span></div><h3>${esc(record.title)}</h3>${recordDetails(record)}</article>`;}
function recordFilters(){return `<div class="record-filters" aria-label="资料筛选"><button data-record-filter="all" aria-pressed="${recordFilter==='all'}">全部可见</button><button data-record-filter="mine" aria-pressed="${recordFilter==='mine'}">我上传的</button></div>`;}
const filteredRecords=key=>trip[key].filter(record=>recordFilter!=='mine'||ownsRecord(record,session.userId));
content.addEventListener('click',event=>{const button=event.target.closest('[data-record-filter]');if(!button)return;recordFilter=button.dataset.recordFilter;render();});
const overview=createDayView(id=>{
 if(view!=='itinerary'){view='itinerary';render();}
 document.getElementById('stop-'+id)?.scrollIntoView({block:'center'});
});
let releaseMap;
function disposeMap(){releaseMap?.();releaseMap=null;}
function render(){disposeMap();if(view!=='chat')chat.hide();const d=trip.days[selected];renderStats();overview.render(view==='itinerary'?d:null,selected);document.querySelector('.days').hidden=!['itinerary','map'].includes(view);
 document.querySelector('.days').innerHTML=trip.days.map((d,i)=>`<button class="day ${i===selected?'active':''}" data-day="${i}" aria-pressed="${i===selected}"><strong>${d.demo?'演示日':d.date?dateLabel(d.date):'第 '+(i+1)+' 天'}</strong><span>${esc(d.city.split('→').at(-1).split('（')[0].trim())}</span></button>`).join('');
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
const planningEntry=(sortable=false)=>'<div class="plan-entry">'+(canEdit()?'<button type="button" class="planner-primary" data-open-planner>调整行程</button>':'')+(sortable?'<button type="button" data-open-sort>拖动排序</button>':'')+newTripButton+(permission==='owner'?'<button type="button" data-open-template>分享攻略模板</button>':'')+'</div>';
const editorContext=()=>({id:tripId,trip,revision,dayIndex:selected,csrf:session.csrf});
const planner=createPlanner({getContext:editorContext,getMapKey:()=>staticMapKey,onSaved:(id,result,dayId)=>{
 if(tripId!==id)return;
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
  const id=destinationButton.dataset.atlasJump;
  collapsedStops.delete(id);view='itinerary';render();
  document.getElementById('stop-'+id)?.scrollIntoView({block:'center'});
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
 if(jump)document.getElementById('stop-'+jump.dataset.jump)?.scrollIntoView({block:'center'});
 if(event.target.closest('[data-open-sort]')&&canEdit())planner.openSort();
 if(event.target.closest('[data-first-stop]')&&canEdit())planner.firstStop();
 if(event.target.closest('[data-open-planner]')&&canEdit())planner.open();
 if(event.target.closest('[data-retry-trip]'))location.reload();
 if(event.target.closest('[data-open-template]')&&permission==='owner')void templateShare.open();
 if(event.target.closest('[data-new-trip]')&&session)tripStarter.open();
});
content.addEventListener('error',restoreThumbnail,true);
const chat=createChatUI(content,{getTripId:()=>tripId,getUserId:()=>session.userId||session.username,getCsrf:()=>session.csrf,onTripChanged:async id=>{if(id!==tripId)return;const request=tripRequest,result=await api('/api/trips/'+id);if(request!==tripRequest||id!==tripId)return;trip=result.trip;revision=result.revision;for(const stop of trip.days.flatMap(day=>day.stops))if(['completed','incomplete'].includes(stop.progress))collapsedStops.add(stop.id);if(view==='chat')renderStats();else render();}});
content.addEventListener('click',event=>{const button=event.target.closest('[data-route-toggle]');if(!button)return;const panel=button.closest('[data-branch-card]')?.querySelector('.other-routes');if(!panel)return;const expanded=panel.hidden;panel.hidden=!expanded;button.setAttribute('aria-expanded',String(expanded));button.textContent=expanded?'收起方案':canEdit()?'切换方案':'比较方案';});
content.addEventListener('click',async event=>{const button=event.target.closest('[data-route-group]');if(!button||branchSaving||!canEdit())return;branchSaving=true;const request=tripRequest,id=tripId;button.disabled=true;button.textContent='正在保存选择…';try{const result=await api('/api/trips/'+id+'/route-groups/'+button.dataset.routeGroup,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({optionId:button.dataset.routeOption,revision})});if(request!==tripRequest)return;trip=result.trip;revision=result.revision;render();const card=content.querySelector('[data-branch-card="'+button.dataset.routeGroup+'"]');card?.querySelector('.branch-heading')?.scrollIntoView({block:'nearest'});card?.querySelector('[data-route-toggle]')?.focus({preventScroll:true});}catch(error){if(request===tripRequest){if(error.status===409){const result=await api('/api/trips/'+id);trip=result.trip;revision=result.revision;}render();alert(error.message);}}finally{branchSaving=false;}});
const sharing=createSharingUI({openTemplate:()=>templateShare.open(),getTripId:()=>tripId,getTripTitle:()=>trip.title,getCsrf:()=>session.csrf});
document.querySelector('.days').addEventListener('click',e=>{const b=e.target.closest('[data-day]');if(!b)return;const wasScrolled=document.querySelector('.days').getBoundingClientRect().top<=1;selected=Number(b.dataset.day);render();if(wasScrolled)content.scrollIntoView({block:'start'});const active=document.querySelector(`[data-day="${selected}"]`);active.focus({preventScroll:true});active.scrollIntoView({block:'nearest',inline:'center'});});
document.querySelector('.bottom-nav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;view=b.dataset.view;render();content.focus({preventScroll:true});content.scrollIntoView({block:'start'});});
content.addEventListener('change',async e=>{const progress=e.target.closest('[data-stop-progress]');if(progress){const request=tripRequest;progress.disabled=true;try{const result=await api(`/api/trips/${tripId}/stops/${progress.dataset.stopProgress}/progress`,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({progress:progress.value})});if(request!==tripRequest)return;const stop=trip.days.flatMap(d=>d.stops).find(s=>s.id===progress.dataset.stopProgress);revision=result.revision;if(stop)Object.assign(stop,result);collapsedStops.add(progress.dataset.stopProgress);render();}catch(error){progress.disabled=false;alert(error.message);}return;}const input=e.target.closest('[data-preparation]');if(!input)return;const request=tripRequest;input.disabled=true;try{const result=await api(`/api/trips/${tripId}/${input.dataset.prepGroup?'route-groups/'+input.dataset.prepGroup:'stops/'+input.dataset.stop}/preparations/${input.dataset.preparation}`,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({done:input.checked})});if(request!==tripRequest)return;const target=input.dataset.prepGroup?trip.days.flatMap(d=>d.routeGroups||[]).find(g=>g.id===input.dataset.prepGroup):trip.days.flatMap(d=>d.stops).find(s=>s.id===input.dataset.stop),item=target?.preparations?.find(p=>p.id===input.dataset.preparation);revision=result.revision;if(item)item.done=result.done;render();}catch(error){input.checked=!input.checked;input.disabled=false;alert(error.message);}});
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
content.addEventListener('click',async e=>{const button=e.target.closest('[data-booking-used]');if(!button)return;const request=tripRequest;button.disabled=true;try{const used=button.dataset.used==='true';const result=await api(`/api/trips/${tripId}/bookings/${button.dataset.bookingUsed}/used`,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({used})});if(request!==tripRequest)return;const booking=trip.bookings.find(b=>b.id===button.dataset.bookingUsed);revision=result.revision;if(booking)booking.used=result.used;render();}catch(error){button.disabled=false;alert(error.message);}});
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
async function loadTrip(id,historyMode='replace'){disposeMap();document.body.classList.remove('no-trip');overview.render(null);const request=++tripRequest;chat.hide();sharing.close();document.querySelector('#share-trip-button').hidden=true;document.querySelector('.hero-edit-button').hidden=true;document.querySelector('[data-manage-trip]').hidden=true;document.querySelector('.bottom-nav').textContent='';document.querySelector('.days').textContent='';content.innerHTML='<div class="empty-state" role="status">正在打开旅行…</div>';try{const [result,members]=await Promise.all([api('/api/trips/'+id),api('/api/trips/'+id+'/participants')]);if(request!==tripRequest)return;participants=members.participants;recordFilter='all';trip=result.trip;revision=result.revision;applyTripTheme(trip);tripId=id;permission=result.permission;const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-'),todayIndex=trip.days.findIndex(day=>day.date===today);selected=todayIndex>=0?todayIndex:0;collapsedStops=new Set(trip.days.flatMap(day=>day.stops).filter(stop=>['completed','incomplete'].includes(stop.progress)).map(stop=>stop.id));if(!canEdit()&&view==='chat')view='itinerary';document.querySelector('#share-trip-button').hidden=permission!=='owner';if(permission==='owner')void sharing.check(id);document.querySelector('.hero-edit-button').hidden=false;document.querySelector('.hero-edit-button').textContent=canEdit()?'编辑旅行':'我的旅行';document.querySelector('.hero-edit-button').href=canEdit()?'/admin?trip='+encodeURIComponent(id):'/admin';document.querySelector('[data-manage-trip]').hidden=!canEdit();document.querySelector('[data-manage-trip]').href='/admin?trip='+encodeURIComponent(id);document.title=trip.title+' · 旅行手册';document.querySelector('.hero-title').innerHTML=destination();document.querySelector('.trip-date').textContent=tripDate(trip.startDate,trip.endDate);document.querySelector('#trip-notice').textContent=trip.notice;document.querySelector('#public-trip-selector').value=id;history[historyMode+'State'](null,'',tripPath(id));try{localStorage.setItem('trip-last:'+session.userId,id);}catch{}render();}catch(error){if(request===tripRequest)unavailable(error.status===404||error.status===403?'无法查看旅行':'暂时无法打开旅行');}}
function unavailable(message){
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

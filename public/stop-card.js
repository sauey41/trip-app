import {readable,linkName,isResourceBucket,stopResourceRows,automaticStopMap} from './reading.js';
import {googlePlaceLink} from './place-links.js';
import {esc,showsResource,labels,mapUrl,safeUrl} from './shared.js';
import {shouldShowStopMap} from './map-visibility.js';
import {preparationList} from './preparations.js';
import {activeStops} from './branches.js';
import {legRow} from './journey.js';
import {placeThumb} from './planner.js';
import {photoStrip} from './lens.js';

const paths={
 navigate:'M21 3 3 10l8 3 3 8 7-18Z',
 reference:'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.4',
 calendar:'M5 3v4m14-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2Zm2 9h2m4 0h2m-8 4h2m4 0h2',plane:'m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2',ticket:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm12 0v3m0 3v2m0 3v3',walk:'M7 5h10a4 4 0 0 1 0 8H7a4 4 0 0 0 0 8h10M7 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm10 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6',map:'m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3V5Zm6-3v17m6-14v17',hotel:'M3 21V7h18v14M7 7V3h10v4M8 11h1m6 0h1m-8 4h1m6 0h1m-6 6v-3h4v3',museum:'m2 8 10-6 10 6H2Zm3 3v8m7-8v8m7-8v8M2 22h20',arrow:'M7 17 17 7M7 7h10v10',check:'m5 12 4 4L19 6M3 3h18v18H3z',chat:'M4 4h16v12H9l-5 4V4Zm4 5h8m-8 3h5'};
export const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.walk}"/></svg>`;
function tipText(value){return String(value||'').split(/\n+/).map(line=>line.trim()).filter(Boolean).map(line=>{const match=/^([^：:\d]{1,12})[:：]\s*/.exec(line);return `<p>${match?`<strong>${esc(match[1])}：</strong>${readable(line.slice(match[0].length))}`:readable(line)}</p>`;}).join('');}
const titleHtml=value=>esc(value).replace(/(（[^（）\n]{1,7}）|商店|酒店|车站|餐厅|商场|美术馆|博物馆|咖啡馆|书店|公园|教堂|会场|机场|码头)/g,'<span class="keep-together">$1</span>');
function shopList(shops,showMap,staticMapKey){return shops?.length?`<section class="shop-section"><strong>逛店顺序</strong><ul class="shop-list">${shops.map(shop=>{const name=String(shop.name||''),cut=name.lastIndexOf(' '),characters=[...name],splitChinese=cut<0&&/\p{Script=Han}/u.test(name)&&characters.length>4,lead=cut>0?name.slice(0,cut+1):splitChinese?characters.slice(0,-4).join(''):'',tail=cut>0?name.slice(cut+1):splitChinese?characters.slice(-4).join(''):name;return `<li>${placeThumb(shop,staticMapKey,{photos:false})}<div class="shop-copy"><div class="shop-heading">${shop.tag?`<span class="shop-tag">${esc(shop.tag)}</span>`:''}<span class="shop-name">${esc(lead)}<span class="shop-tail">${esc(tail)}${showMap&&shop.location?`<a class="shop-map" href="${esc(mapUrl(shop.location))}" target="_blank" rel="noopener noreferrer" aria-label="导航到 ${esc(shop.name)}" title="导航到 ${esc(shop.name)}">${icon('map')}</a>`:''}</span></span></div>${shop.detail?`<p>${readable(shop.detail)}</p>`:''}</div></li>`;}).join('')}</ul></section>`:'';}
function stopLink(url,label,symbol){
 const href=safeUrl(url);
 return href?`<a class="card-action" data-resource="${symbol==='navigate'?'map':'reference'}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${icon(symbol)}${esc(label)}</a>`:'';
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
export const groupViews=new Map();
function groupPanel(stop,groups){
 if(!groups.length)return '';
 const chosen=groups.some(g=>g.id===groupViews.get(stop.id))?groupViews.get(stop.id):groups[0].id;
 const tabs=groups.map(g=>`<button type="button" data-view-group="${esc(g.id)}" aria-pressed="${g.id===chosen}">${esc(g.title.slice(5))}</button>`).join('');
 return `<section class="parallel-view" data-parallel="${esc(stop.id)}"><strong>同时段分组</strong><div class="parallel-tabs">${tabs}</div>${groups.map(g=>`<div data-group-body="${esc(g.id)}" ${g.id===chosen?'':'hidden'}>${extensionBody(g.body,stop)}</div>`).join('')}</section>`;
}
function resources(stop,key,showAutomatic=false){
 if(!showsResource(stop,key))return '';
 const map=key==='map',title=map?'地图导航':'参考链接',rows=stopResourceRows(stop,key);
 if(map&&!rows.length&&showAutomatic){
  const url=automaticStopMap(stop);if(url)rows.push({url,title:linkName(url,true,stop.title)});
 }
 const links=rows.map(row=>stopLink(row.url,row.title+(rows.length===1?' · '+title:''),map?'navigate':'reference')).join('');
 return rows.length<=1?links:`<details class="resource-menu" data-resource="${key}"><summary class="card-action">${title} · ${rows.length}</summary><div class="resource-options">${links}</div></details>`;
}
export function previousToBranch(day,group){
 const ids=new Set(group.options.flatMap(option=>option.stopIds));
 const start=day.stops.findIndex(s=>ids.has(s.id));
 return activeStops(day).filter(s=>day.stops.indexOf(s)<start).at(-1);
}

function editStationLink(url,title){
 return `<a class="station-edit" href="${esc(url)}" aria-label="编辑此站 · ${esc(title)}" title="编辑此站" target="_blank" rel="noopener">
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M14 5l5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z"/></svg>
 </a>`;
}

export function renderStopCard(s,index,stops,{day,time,staticMapKey,editable,folded=false,preview=false,previous=stops[index-1],editUrl}){
 const progress=s.progress??(s.status==='done'?'completed':'upcoming');
 const updated=s.progressUpdatedAt?new Date(s.progressUpdatedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
 const map=resources(s,'map',s.layout==='area'?!!s.location:shouldShowStopMap(stops,index));
 const reference=resources(s,'reference');
 const summary=s.layout!=='area'&&s.description?s.description:'';
 const tips=s.tips||s.cost?`<aside class="card-note">${icon('info')}<div>${s.extensions?.some(e=>e.title==='原稿提醒')?'<small>MiMo 提炼</small>':''}${tipText(s.tips)}${s.cost?`<p data-card-cost><strong>参考价：</strong>${esc(s.cost)}</p>`:''}</div></aside>`:'';
 const checklist=preparationList(s.preparations,{stopId:s.id,editable});
 const {gallery='',action=''}=photoStrip(s,editable);
 const extensions=groupPanel(s,(s.extensions||[]).filter(e=>e.title.startsWith('同行分组｜')))+(s.extensions||[]).filter(e=>!isResourceBucket(e.title)&&!e.title.startsWith('同行分组｜')).map(ext=>`<details class="plan-b" data-extension-id="${esc(ext.id)}"><summary>${esc(ext.title)}</summary>${extensionBody(ext.body,s)}</details>`).join('');
 const actions=map+reference+action;
 const brief=summary&&!summary.includes('\n')&&Array.from(summary).length<=36;
 const summaryLine=summary?`<p class="journey-summary" id="summary-${esc(s.id)}" ${folded?'hidden':''}>${readable(summary)}</p>`:'';
 const detail=`${brief?'':summaryLine}
  ${shopList(s.shops,showsResource(s,'map'),staticMapKey)}${tips}${checklist}${gallery}${extensions}
  ${s.alternative?`<details class="plan-b"><summary>其他提示</summary><p>${esc(s.alternative)}</p></details>`:''}
  ${s.source?`<small class="source">${esc(s.source)}</small>`:''}`.trim();
 const control=editable?`<select class="journey-status" data-stop-progress="${esc(s.id)}" aria-label="${esc(s.title)}的行程进度">${['upcoming','completed','incomplete'].map(value=>`<option value="${value}" ${value===progress?'selected':''}>${labels[value]}</option>`).join('')}</select>`:
  `<span class="journey-status">${preview?'备选':labels[progress]}</span>`;
 const tag=s.status==='confirmed'||(!preview&&s.status==='optional')?labels[s.status]:'';
 const hasDetails=brief||detail||actions;
 const foldLabel=folded?'展开详情':'收起';
 const foldButton=hasDetails?`<button type="button" class="journey-fold" data-toggle-stop="${esc(s.id)}" aria-expanded="${!folded}" aria-controls="body-${esc(s.id)}${brief?' summary-'+esc(s.id):''}" title="${foldLabel}"><span>${foldLabel}</span></button>`:'';
 return legRow(previous,s,{editable,first:!previous})+`<article class="journey-card progress-${progress}" id="stop-${esc(s.id)}">
  <div class="journey-top">
   ${placeThumb(s,staticMapKey,{city:day.city})}
   ${editUrl?editStationLink(editUrl,s.title):''}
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

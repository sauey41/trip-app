import {esc} from './shared.js';
import {decisionReferenceLinks,preparationList} from './preparations.js';
function priority(group,option){
 if(group.kind!=='choice')return '';
 const plan=/^Plan\s+([A-B])(?=$|[\s·：:｜—-])/i.exec(option.title)?.[1]?.toUpperCase();
 return plan==='A'?'优先项':plan==='B'?'备用项':'';
}
function decisionLinks(group){
 const links=decisionReferenceLinks(group.decisionLinks);
 return links?`<section class="branch-sources"><h4>选择前参考</h4><div>${links}</div></section>`:'';
}
function handoffParts(note=''){
 const lines=note.split('\n').map(line=>line.trim()).filter(Boolean);
 return {
  timing:lines.filter(line=>line.startsWith('选择时机：')).map(line=>line.slice(5)).join(' · '),
  next:lines.filter(line=>!line.startsWith('选择时机：')).join('\n')
 };
}
export function branchCard(group,day,{editable,renderStop,icon}){
 const chosen=group.options.find(o=>o.id===group.selectedOptionId),stops=ids=>ids.map(id=>day.stops.find(s=>s.id===id)).filter(Boolean);
 const {timing,next}=handoffParts(group.mergeNote);
 const priorityTag=option=>{const label=priority(group,option);return label?`<span class="route-priority ${label==='优先项'?'route-primary':''}">${label}</span>`:'';};
 const optionCard=option=>`<section class="route-option"><div class="route-option-heading"><div class="route-option-title">${priorityTag(option)}<strong>${esc(option.title)}</strong></div><span>${option.stopIds.length?`${option.stopIds.length} 站`:'直接接主线'}</span></div><p>${esc(option.condition)}</p><div class="route-option-actions">${editable?`<button type="button" data-route-group="${esc(group.id)}" data-route-option="${esc(option.id)}">${group.kind==='optional'?'选择此安排':'采用此方案'}</button>`:''}${option.stopIds.length?`<details class="route-preview"><summary>查看路线详情</summary><div class="route-steps">${stops(option.stopIds).map((s,i,a)=>renderStop(s,i,a,true)).join('')}</div></details>`:''}</div></section>`;
 const alternatives=group.options.filter(o=>o.id!==group.selectedOptionId);
 return `<article class="stop branch-stop" data-branch-card="${esc(group.id)}"><div class="time"><strong>${esc(group.time)||'择时'}</strong><span class="time-kind">${group.kind==='optional'?'可选':'分岔'}</span></div><div class="marker">${icon('map')}</div><div class="stop-content branch-content"><div class="branch-heading"><span class="branch-eyebrow">${group.time?esc(group.time)+' · ':''}${group.kind==='optional'?'顺路可选':'路线选择'}</span><div class="branch-heading-actions"><span class="branch-state">${chosen?'已采用':'尚未选择'}</span>${chosen?`<button type="button" class="route-switch" data-route-toggle="${esc(group.id)}" aria-expanded="false" aria-controls="route-options-${esc(group.id)}">${editable?'切换方案':'比较方案'}</button>`:''}</div></div><h3>${esc(group.title)}</h3>${timing?`<p class="branch-timing">${esc(timing)}</p>`:''}${decisionLinks(group)}${!editable?'<p class="branch-readonly">你可以展开比较方案，路线选择由有编辑权限的同行者操作。</p>':''}${preparationList(group.preparations,{groupId:group.id,editable,title:'选择前确认'})}${chosen?`<section class="other-routes" id="route-options-${esc(group.id)}" hidden><h4>其他方案 · ${alternatives.length}</h4>${alternatives.map(optionCard).join('')}${editable?`<button class="route-clear" data-route-group="${esc(group.id)}" data-route-option="">清除选择，重新比较</button>`:''}</section><div class="chosen-route"><strong class="chosen-route-title">${priorityTag(chosen)}当前：${esc(chosen.title)}</strong><p>${esc(chosen.condition)}</p>${chosen.stopIds.length?`<div class="route-steps">${stops(chosen.stopIds).map((s,i,a)=>renderStop(s,i,a,false)).join('')}</div>`:'<p class="route-skip">此段不加站，继续下方共同安排。</p>'}</div>`:`${group.options.map(optionCard).join('')}`}${next?`<section class="branch-next"><h4>会合与下一站</h4><p>${esc(next)}</p></section>`:''}</div></article>`;
}

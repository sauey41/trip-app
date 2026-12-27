import {esc,compareBookingTime} from './shared.js';
import {preparationRows} from './preparations.js';
import {isResourceBucket} from './reading.js';

const scopes={all:'全部',days:'行程',bookings:'预订',tickets:'票券',pending:'待办'};
const normalize=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
function dateText(date){
 return date?date.slice(5).replace('-','/'):'日期待定';
}
function searchable(row,values){
 const date=row.date||'';
 const parts=date.split('-').map(Number);
 const local=date?parts[1]+'月'+parts[2]+'日':'';
 const numeric=date?parts[1]+'/'+parts[2]:'';
 const heading=normalize([row.title,row.meta,row.date,dateText(date),local,numeric,row.time].join(' '));
 const details=values.filter(Boolean);
 return {...row,heading,details,search:heading+' '+normalize(details.join(' '))};
}

// Build only from the trip already filtered for this member, including local edits.
export function searchRows(trip){
 const rows=[];
 for(const [dayIndex,day] of trip.days.entries()){
  const base={section:'days',date:day.date,dayIndex};
  const options=new Map();
  for(const group of day.routeGroups||[]){
   for(const option of group.options)for(const id of option.stopIds)options.set(id,option.title);
   rows.push(searchable({...base,id:group.id,group:true,title:group.title,time:group.time,meta:'路线选择'},
    [day.city,group.mergeNote,...group.options.flatMap(o=>[o.title,o.condition]),...(group.preparations||[]).flatMap(p=>[p.title,p.detail,...(p.decisionLinks||[]).map(l=>l.title)]),...(group.decisionLinks||[]).map(l=>l.title)]));
  }
  for(const stop of day.stops){
   const title=stop.title||'未命名站点';
   const meta=[day.city,options.get(stop.id)].filter(Boolean).join(' · ');
   const shops=(stop.shops||[]).flatMap(shop=>[shop.name,shop.location,shop.detail]);
   const extra=(stop.extensions||[]).filter(e=>!isResourceBucket(e.title)).flatMap(e=>[e.title,e.body]);
   rows.push(searchable({...base,id:stop.id,title,meta,time:stop.time},
    [stop.location,stop.description,stop.tips,stop.transport,stop.alternative,stop.cost,...shops,...extra,...(stop.resourceLabels||[]).map(l=>l.title),...(stop.preparations||[]).map(p=>p.title)]));
  }
 }
 for(const section of ['bookings','tickets']){
  for(const record of trip[section]){
   const meta=[scopes[section],record.used?'已使用':'',record.location].filter(Boolean).join(' · ');
   rows.push(searchable({section,id:record.id,title:record.title,date:record.date,time:record.time,meta},
    [record.reference,record.notes,record.attachment?.name]));
  }
 }
 for(const {day,dayIndex,stop,group,item} of preparationRows(trip,true)){
  if(item.done)continue;
  const parent=group||stop;
  rows.push(searchable({section:'pending',dayIndex,date:day.date,time:parent.time,meta:parent.title,title:item.title,
   group:!!group,id:parent.id,prep:item.id},[day.city,item.detail]));
 }
 return rows.sort(compareBookingTime);
}

export function filterRows(rows,scope,query){
 const words=normalize(query).split(' ').filter(Boolean);
 return rows.filter(row=>(scope==='all'?row.section!=='pending':row.section===scope)&&
  words.every(word=>row.search.includes(word)));
}

// When the match is inside a stop, show which shop or note matched.
function matchHint(row,query){
 if(row.section!=='days')return '';
 const word=normalize(query).split(' ').find(w=>w&&!row.heading.includes(w));
 if(!word)return '';
 for(const raw of row.details){
  const text=String(raw).replace(/\s+/g,' ').trim();
  const index=normalize(text).indexOf(word);
  if(index<0)continue;
  const start=Math.max(0,index-6);
  return '<small class="finder-match">'+(start?'…':'')+esc(text.slice(start,start+64))+'</small>';
 }
 return '';
}

export function createTripFinder({button,getTrip,onChoose}){
 const dialog=document.createElement('dialog');
 dialog.className='trip-finder';
 dialog.setAttribute('aria-labelledby','finder-heading');
 dialog.innerHTML=`<header><h2 id="finder-heading">查找这趟旅行</h2><button type="button" data-dismiss>关闭</button></header>
  <input type="search" placeholder="搜索地点、日期、店铺或确认号" aria-label="搜索这趟旅行" autocomplete="off">
  <div class="finder-scopes">${Object.entries(scopes).map(([key,title])=>`<button type="button" data-scope="${key}">${title}</button>`).join('')}</div>
  <span class="finder-count" role="status"></span><div class="finder-list"></div>`;
 document.body.append(dialog);
 const input=dialog.querySelector('input'),list=dialog.querySelector('.finder-list');
 let scope='all',rows=[],results=[],source;
 function render(){
  results=filterRows(rows,scope,input.value);
  for(const tab of dialog.querySelectorAll('[data-scope]'))tab.setAttribute('aria-pressed',String(scope===tab.dataset.scope));
  dialog.querySelector('.finder-count').textContent=scope==='pending'?'当前路线 · '+results.length+' 项待办':'找到 '+results.length+' 项';
  list.innerHTML=results.map((row,index)=>`<button type="button" data-result="${index}">
   <span class="finder-date">${esc(dateText(row.date))}<small>${esc(row.time||'待定')}</small></span>
   <span class="finder-title"><strong>${esc(row.title)}</strong><small>${esc(row.meta)}</small>${matchHint(row,input.value)}</span>
   <span aria-hidden="true">›</span></button>`).join('')||
   `<p>${input.value.trim()?'没有匹配的内容，换个关键词试试。':scope==='pending'?'当前路线没有未完成的待办。':'这里还没有记录。'}</p>`;
  list.scrollTop=0;
 }
 function open(initial='all'){
  if(dialog.open)return;
  source=getTrip();
  if(!source)return;
  rows=searchRows(source);
  scope=initial;
  input.value='';render();dialog.showModal();
  if(scope==='pending')dialog.querySelector('[data-scope="pending"]').focus();
  else input.focus();
 }
 button.addEventListener('click',()=>open());
 input.addEventListener('input',render);
 dialog.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Escape'){event.preventDefault();dialog.close();return;}
  const current=event.target.closest('[data-result]');
  if(event.key==='Enter'&&event.target===input){list.querySelector('button')?.click();return;}
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  if(!current)list.querySelector('button')?.focus();
  else if(event.key==='ArrowDown')current.nextElementSibling?.focus();
  else (current.previousElementSibling||input).focus();
 });
 dialog.addEventListener('click',event=>{
  const target=event.target.closest('button');
  if(!target)return;
  if(!target.hasAttribute('data-dismiss')&&source!==getTrip()){
   source=getTrip();
   if(!source){dialog.close();return;}
   rows=searchRows(source);render();
   dialog.querySelector('.finder-count').textContent='行程有更新，请重新选择。';
   return;
  }
  if(target.dataset.scope){scope=target.dataset.scope;render();return;}
  const result=results[target.dataset.result];
  dialog.close();
  if(result&&source===getTrip())onChoose(result);
 });
 dialog.addEventListener('close',()=>{if(dialog.open)return;source=null;rows=[];results=[];input.value='';list.replaceChildren();});
 document.addEventListener('keydown',event=>{
  if(event.key.toLowerCase()!=='k'||!(event.ctrlKey||event.metaKey)||event.altKey||document.querySelector('dialog[open]')||!getTrip())return;
  event.preventDefault();open();
 });
 return {open,close:()=>dialog.close()};
}

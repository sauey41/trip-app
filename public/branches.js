export const routeGroups=day=>day?.routeGroups||[];
const groupKey=value=>String(value||'').trim().toLowerCase().replace(/[\s·｜|]/g,'');
export function stopScope(day,stopId){for(const group of routeGroups(day))for(const option of group.options)if(option.stopIds.includes(stopId))return groupKey(group.title)+'/'+groupKey(option.title);return '';}
export function mergeRouteGroups(day,incoming,stopIds){
 day.routeGroups??=[];
 for(const source of incoming||[]){
  const group=structuredClone(source);for(const option of group.options)option.stopIds=option.stopIds.map(id=>stopIds.get(id)||id);
  const refs=new Set(group.options.flatMap(o=>o.stopIds));
  const previous=day.routeGroups.find(g=>groupKey(g.title)===groupKey(group.title)||g.options.some(o=>o.stopIds.some(id=>refs.has(id))));
  if(!previous){day.routeGroups.push(group);continue;}
  const chosen=previous.options.find(o=>o.id===previous.selectedOptionId),oldPreps=new Map((previous.preparations||[]).map(p=>[groupKey(p.title),p]));
  group.id=previous.id;
  if(!group.decisionLinks?.length&&previous.decisionLinks?.length)group.decisionLinks=structuredClone(previous.decisionLinks);
  group.preparations=(group.preparations||[]).map(p=>{
   const old=oldPreps.get(groupKey(p.title));
   if(!old)return p;
   const copy={...p,id:old.id,done:old.done};
   if(!copy.detail&&old.detail)copy.detail=old.detail;
   if(!copy.decisionLinks?.length&&old.decisionLinks?.length)copy.decisionLinks=structuredClone(old.decisionLinks);
   return copy;
  });
  // Keep unmentioned paths and stops. Dropping their references would promote
  // them to the shared timeline during a partial import.
  for(const old of previous.options){
   const option=group.options.find(o=>groupKey(o.title)===groupKey(old.title));
   if(!option){
    const kept=old.stopIds.filter(id=>!refs.has(id)&&day.stops.some(s=>s.id===id));
    if(kept.length||!old.stopIds.length)group.options.push({...old,stopIds:kept});
    continue;
   }
   option.id=old.id;
   const union=new Set([...old.stopIds.filter(id=>!refs.has(id)),...option.stopIds]);
   option.stopIds=day.stops.filter(s=>union.has(s.id)).map(s=>s.id);
  }
  for(const prep of previous.preparations||[])if(!group.preparations.some(p=>p.id===prep.id))group.preparations.push(prep);
  group.selectedOptionId=chosen?group.options.find(o=>groupKey(o.title)===groupKey(chosen.title))?.id||'':'';
  group.choiceUpdatedAt=previous.choiceUpdatedAt||'';group.choiceUpdatedBy=previous.choiceUpdatedBy||'';group.choiceLog=previous.choiceLog||[];
  day.routeGroups[day.routeGroups.indexOf(previous)]=group;
 }
}
export function activeStops(day){
 const inactive=new Set(routeGroups(day).flatMap(group=>group.options.filter(option=>option.id!==group.selectedOptionId).flatMap(option=>option.stopIds)));
 return (day?.stops||[]).filter(stop=>!inactive.has(stop.id));
}
export const activeStopIds=trip=>new Set((trip.days||[]).flatMap(day=>activeStops(day).map(stop=>stop.id)));
export function timelineItems(day){
 const membership=new Map(routeGroups(day).flatMap(group=>group.options.flatMap(option=>option.stopIds.map(id=>[id,group])))),emitted=new Set(),items=[];
 for(const stop of day.stops){const group=membership.get(stop.id);if(!group)items.push({stop});else if(!emitted.has(group.id)){items.push({group});emitted.add(group.id);}}
 return items;
}
export function pruneRouteGroups(day){
 const ids=new Set(day.stops.map(s=>s.id));
 day.routeGroups=routeGroups(day).map(group=>({...group,options:group.options.map(option=>({...option,stopIds:option.stopIds.filter(id=>ids.has(id))}))})).filter(group=>group.options.some(option=>option.stopIds.length));
}
export function copyDayWithBranches(day,uid){
 const copy=structuredClone(day),ids=new Map(),optionIds=new Map();copy.id=uid();
 for(const stop of copy.stops){const old=stop.id;stop.id=uid();ids.set(old,stop.id);stop.progress='upcoming';stop.progressUpdatedAt='';stop.progressUpdatedBy='';if(stop.status==='done')stop.status='planned';for(const p of stop.preparations||[]){p.id=uid();p.done=false;}for(const e of stop.extensions||[])e.id=uid();}
 for(const group of routeGroups(copy)){group.id=uid();for(const p of group.preparations||[]){p.id=uid();p.done=false;}group.selectedOptionId='';group.choiceUpdatedAt='';group.choiceUpdatedBy='';group.choiceLog=[];for(const option of group.options){const old=option.id;option.id=uid();optionIds.set(old,option.id);option.stopIds=option.stopIds.map(id=>ids.get(id));}}
 for(const stop of copy.stops){
  if(stop.timing?.variant&&optionIds.has(stop.timing.variant.optionId))stop.timing.variant.optionId=optionIds.get(stop.timing.variant.optionId);
  for(const route of stop.timing?.routes||[])if(ids.has(route.fromStopId))route.fromStopId=ids.get(route.fromStopId);
 }
 return copy;
}

export function routePriority(group,option){
 if(group.kind!=='choice')return '';
 const plan=/^Plan\s+([A-B])(?=$|[\s·：:｜—-])/i.exec(option.title)?.[1]?.toUpperCase();
 return plan==='A'?'优先项':plan==='B'?'备用项':'';
}
export function branchNoteParts(note=''){
 const lines=note.split('\n').map(line=>line.trim()).filter(Boolean);
 return {
  timing:lines.filter(line=>line.startsWith('选择时机：')).map(line=>line.slice(5)).join(' · '),
  next:lines.filter(line=>!line.startsWith('选择时机：')).join('\n')
 };
}

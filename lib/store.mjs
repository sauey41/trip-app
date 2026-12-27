import {createGuides} from './guides.mjs';
import {createInvitations,rememberTrip,clearAccount,invalidateMember} from './invitations.mjs';
import {mkdir,readFile,writeFile,rename,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {emptyTrip,validateTrip} from './model.mjs';
import {organizeCollections} from './collections.mjs';
import {activeStopIds} from '../public/branches.js';
import {protectLegacyRecords,visibleTrip,mergePrivateRecords,canReadRecord} from './record-privacy.mjs';
import {snapshotTemplate, instantiateTemplate, templateView} from './trip-templates.mjs';

const missing=()=>Object.assign(new Error('行程不存在'),{status:404});
const conflict=()=>Object.assign(new Error('其他设备已更新行程，请先导出当前修改，再重新加载。'),{status:409});

export function createStore(directory){
 const file=join(directory,'trips.json'),previous=join(directory,'trips.previous.json');
 let queue=Promise.resolve();
 async function siteOwnerId(){try{return JSON.parse(await readFile(join(directory,'users.json'),'utf8')).users.find(u=>u.role==='owner')?.id||'legacy-owner';}catch(e){if(e.code==='ENOENT')return 'legacy-owner';throw e;}}
 async function readState(){
  try{const state=JSON.parse(await readFile(file,'utf8')),fallback=await siteOwnerId();for(const entry of state.trips){entry.trip=protectLegacyRecords(organizeCollections(entry.trip),entry.ownerId||fallback);for(const stop of entry.trip.days.flatMap(d=>d.stops))if(stop.progress==='active')stop.progress='upcoming';}return state;}catch(e){if(e.code!=='ENOENT')throw e;}
  let legacy;
  try{legacy=JSON.parse(await readFile(join(directory,'trip.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const entry=legacy?{id:'legacy',revision:legacy.revision||0,updatedAt:legacy.updatedAt||null,trip:validateTrip(legacy.trip)}:{id:'starter',revision:0,updatedAt:null,trip:emptyTrip()};
  protectLegacyRecords(entry.trip,entry.ownerId||await siteOwnerId());return {schemaVersion:2,activeTripId:entry.id,trips:[entry]};
 }
 function mutate(fn){const action=queue.then(async()=>{const state=await readState(),result=fn(state);await mkdir(directory,{recursive:true});const temp=join(directory,randomUUID()+'.tmp');await writeFile(temp,JSON.stringify(state,null,2),{mode:0o600});try{await copyFile(file,previous);}catch(e){if(e.code!=='ENOENT')throw e;}await rename(temp,file);return result;});queue=action.catch(()=>{});return action;}
 const summary=({id,revision,updatedAt,trip},permission)=>({id,revision,updatedAt,title:trip.title,subtitle:trip.subtitle,cityTo:trip.cityTo,startDate:trip.startDate,endDate:trip.endDate,days:trip.days.length,permission});
 const access=(entry,userId,siteOwner)=>entry.ownerId?entry.ownerId===userId?'owner':entry.shares?.find(s=>s.userId===userId)?.permission||null:siteOwner?'owner':entry.shares?.find(s=>s.userId===userId)?.permission||null;
 async function list(userId,siteOwner=false){const state=await readState(),trips=state.trips.map(entry=>({entry,permission:userId===undefined?'owner':access(entry,userId,siteOwner)})).filter(({permission})=>permission).map(({entry,permission})=>summary(entry,permission));return {activeTripId:trips.some(t=>t.id===state.activeTripId)?state.activeTripId:trips[0]?.id||null,trips};}
 async function permission(id,userId,siteOwner=false){const state=await readState(),entry=state.trips.find(t=>t.id===id);return entry?access(entry,userId,siteOwner):null;}
 async function ownedTripCount(userId){const state=await readState();return state.trips.filter(entry=>entry.ownerId===userId).length;}
 async function shares(id){const entry=await read(id);return entry.shares||[];}
 async function setShare(id,userId,level){const fallback=await siteOwnerId();if(!['view','edit'].includes(level))throw Object.assign(new Error('分享权限不正确'),{status:400});return mutate(state=>{const entry=state.trips.find(t=>t.id===id);if(!entry)throw missing();entry.shares??=[];const now=new Date().toISOString(),existing=entry.shares.find(s=>s.userId===userId);if(existing){existing.permission=level;existing.updatedAt=now;}else entry.shares.push({userId,permission:level,updatedAt:now});for(const link of state.invitations||[])if(link.tripId===id)link.pending=link.pending.filter(p=>p!==userId);rememberTrip(state,entry,fallback);return {userId,permission:level,updatedAt:now};});}
 async function removeShare(id,userId){const fallback=await siteOwnerId();return mutate(state=>{const entry=state.trips.find(t=>t.id===id);if(!entry)throw missing();const index=entry.shares?.findIndex(s=>s.userId===userId)??-1;if(index<0)throw missing();rememberTrip(state,entry,fallback);invalidateMember(state,id,userId);entry.shares.splice(index,1);for(const record of [...entry.trip.bookings,...entry.trip.tickets]){record.visibleTo=record.visibleTo.filter(id=>id!==userId);if(record.visibility==='selected'&&!record.visibleTo.length)record.visibility='private';}entry.revision++;entry.updatedAt=new Date().toISOString();return {userId};});}
 function removeSharesForUser(userId){return mutate(state=>{clearAccount(state,userId);for(const entry of state.trips){const shares=entry.shares||[],records=[...entry.trip.bookings,...entry.trip.tickets],changed=shares.some(s=>s.userId===userId)||records.some(r=>r.visibleTo.includes(userId));entry.shares=shares.filter(s=>s.userId!==userId);for(const record of records){record.visibleTo=record.visibleTo.filter(id=>id!==userId);if(record.visibility==='selected'&&!record.visibleTo.length)record.visibility='private';}if(changed){entry.revision++;entry.updatedAt=new Date().toISOString();}}return {userId};});}
 async function attachmentVisibleTo(userId,assetId,siteOwner=false){const state=await readState();return state.trips.some(entry=>{if(!access(entry,userId,siteOwner))return false;const trip=entry.trip;return trip.days.some(day=>day.stops.some(stop=>stop.photos?.some(photo=>photo.id===assetId)))||trip.bookings.some(record=>record.attachment?.id===assetId&&canReadRecord(record,userId))||trip.tickets.some(record=>record.attachment?.id===assetId&&canReadRecord(record,userId));});}
 async function assetLinked(assetId){const state=await readState();return state.trips.some(({trip})=>trip.days.some(d=>d.stops.some(s=>s.photos?.some(p=>p.id===assetId)))||[...trip.bookings,...trip.tickets].some(r=>r.attachment?.id===assetId));}
 async function readFor(id,userId){const entry=await read(id),actor=userId||await siteOwnerId();return {...entry,trip:visibleTrip(entry.trip,actor)};}
 async function participants(id){const entry=await read(id);return [...new Set([entry.ownerId||await siteOwnerId(),...(entry.shares||[]).map(s=>s.userId)])];}
 async function actorId(userId){return userId||await siteOwnerId();}
 async function read(id){const state=await readState(),entry=state.trips.find(t=>t.id===(id||state.activeTripId));if(!entry)throw missing();return {...entry,activeTripId:state.activeTripId};}
 async function save(trip,revision,id,userId){const validated=validateTrip(trip),actor=await actorId(userId),fallback=await siteOwnerId();return mutate(state=>{const entry=state.trips.find(t=>t.id===(id||state.activeTripId));if(!entry)throw missing();if(entry.revision!==revision)throw conflict();mergePrivateRecords(validateTrip(entry.trip),validated,actor,new Set([entry.ownerId||fallback,...(entry.shares||[]).map(s=>s.userId)]));validateTrip(validated);const previousGroups=new Map(entry.trip.days.flatMap(d=>(d.routeGroups||[]).map(g=>[g.id,g])));for(const group of validated.days.flatMap(d=>d.routeGroups)){const old=previousGroups.get(group.id);if((old?.selectedOptionId||'')!==group.selectedOptionId){const at=new Date().toISOString();group.choiceUpdatedAt=at;group.choiceUpdatedBy=actor;group.choiceLog=[...(old?.choiceLog||[]),{optionId:group.selectedOptionId,label:group.options.find(o=>o.id===group.selectedOptionId)?.title||'清除选择',at,by:actor}].slice(-100);}else{group.choiceUpdatedAt=old?.choiceUpdatedAt||'';group.choiceUpdatedBy=old?.choiceUpdatedBy||'';group.choiceLog=old?.choiceLog||[];}}const old=new Map(entry.trip.days.flatMap(d=>d.stops).map(s=>[s.id,s]));const now=new Date().toISOString();for(const stop of validated.days.flatMap(d=>d.stops)){const previous=old.get(stop.id);if(previous&&(previous.progress??(previous.status==='done'?'completed':'upcoming'))!==stop.progress){stop.progressUpdatedAt=now;stop.progressUpdatedBy='admin';}else if(previous){stop.progressUpdatedAt=previous.progressUpdatedAt||'';stop.progressUpdatedBy=previous.progressUpdatedBy||'';}}entry.trip=validated;entry.revision++;entry.updatedAt=now;return {...entry,activeTripId:state.activeTripId};});}
 async function create(trip,ownerId,siteOwner=false){const validated=validateTrip(trip||emptyTrip()),actor=await actorId(ownerId);mergePrivateRecords(emptyTrip(),validated,actor,new Set([actor]));for(const group of validated.days.flatMap(d=>d.routeGroups)){group.choiceLog=[];group.choiceUpdatedAt='';group.choiceUpdatedBy='';if(group.selectedOptionId){const at=new Date().toISOString();group.choiceUpdatedAt=at;group.choiceUpdatedBy=actor;group.choiceLog=[{optionId:group.selectedOptionId,label:group.options.find(o=>o.id===group.selectedOptionId).title,at,by:actor}];}}return mutate(state=>{if(state.trips.length>=100)throw Object.assign(new Error('最多保存 100 趟旅行'),{status:400});if(!trip)validated.title='新旅行 '+(state.trips.length+1);const entry={id:randomUUID(),ownerId:ownerId||null,revision:0,updatedAt:new Date().toISOString(),trip:validated};state.trips.push(entry);if(siteOwner)state.activeTripId=entry.id;return {...entry,activeTripId:state.activeTripId};});}
 function select(id){return mutate(state=>{if(!state.trips.some(t=>t.id===id))throw missing();state.activeTripId=id;return {activeTripId:id};});}
 async function remove(id){const fallback=await siteOwnerId();return mutate(state=>{if(state.trips.length<=1)throw Object.assign(new Error('至少保留一趟旅行'),{status:400});const index=state.trips.findIndex(t=>t.id===id);if(index<0)throw missing();rememberTrip(state,state.trips[index],fallback);if(state.invitations)state.invitations=state.invitations.filter(l=>l.tripId!==id);state.trips.splice(index,1);if(state.guides)state.guides=state.guides.filter(g=>g.tripId!==id);if(state.templates)state.templates=state.templates.filter(template=>template.tripId!==id);if(state.activeTripId===id)state.activeTripId=state.trips[0].id;return {activeTripId:state.activeTripId};});}
 function requireActive(entry,stopId){if(!activeStopIds(entry.trip).has(stopId))throw Object.assign(new Error('请先采用该路线，再更新其中的进度或待办'),{status:400});}
 async function setRouteChoice(tripId,groupId,optionId,revision,userId){const actor=await actorId(userId);return mutate(state=>{const entry=state.trips.find(t=>t.id===tripId);if(!entry)throw missing();if(entry.revision!==revision)throw conflict();const group=entry.trip.days.flatMap(d=>d.routeGroups||[]).find(g=>g.id===groupId);if(!group)throw missing();if(typeof optionId!=='string'||optionId&&!group.options.some(o=>o.id===optionId))throw Object.assign(new Error('路线方案不存在'),{status:400});if(group.selectedOptionId!==optionId){const at=new Date().toISOString();group.selectedOptionId=optionId;group.choiceUpdatedAt=at;group.choiceUpdatedBy=actor;group.choiceLog=[...(group.choiceLog||[]),{optionId,label:group.options.find(o=>o.id===optionId)?.title||'清除选择',at,by:actor}].slice(-100);entry.revision++;entry.updatedAt=at;}return {...entry,activeTripId:state.activeTripId};});}
 function setGroupPreparation(tripId,groupId,itemId,done){if(typeof done!=='boolean')throw Object.assign(new Error('完成状态不正确'),{status:400});return mutate(state=>{const entry=state.trips.find(t=>t.id===tripId);if(!entry)throw missing();const group=entry.trip.days.flatMap(d=>d.routeGroups||[]).find(g=>g.id===groupId),item=group?.preparations?.find(p=>p.id===itemId);if(!item)throw missing();item.done=done;entry.revision++;entry.updatedAt=new Date().toISOString();return {done,revision:entry.revision,allDone:group.preparations.every(p=>p.done)};});}
 function setPreparation(tripId,stopId,itemId,done){if(typeof done!=='boolean')throw Object.assign(new Error('完成状态不正确'),{status:400});return mutate(state=>{const entry=state.trips.find(t=>t.id===tripId);if(!entry)throw missing();const stop=entry.trip.days.flatMap(d=>d.stops).find(s=>s.id===stopId);const item=stop?.preparations?.find(p=>p.id===itemId);if(!item)throw missing();requireActive(entry,stopId);item.done=done;entry.revision++;entry.updatedAt=new Date().toISOString();return {done,revision:entry.revision,allDone:stop.preparations.every(p=>p.done)};});}
 async function setBookingUsed(tripId,bookingId,used,userId){const actor=await actorId(userId);if(typeof used!=='boolean')throw Object.assign(new Error('使用状态不正确'),{status:400});return mutate(state=>{const entry=state.trips.find(t=>t.id===tripId);if(!entry)throw missing();const booking=entry.trip.bookings.find(b=>b.id===bookingId);if(!booking)throw missing();if(booking.ownerId!==actor)throw Object.assign(new Error('只能核销自己的预订资料'),{status:403});booking.used=used;entry.revision++;entry.updatedAt=new Date().toISOString();return {used,revision:entry.revision};});}
 function setProgress(tripId,stopId,progress){if(!['upcoming','completed','incomplete'].includes(progress))throw Object.assign(new Error('进度选项不正确'),{status:400});return mutate(state=>{const entry=state.trips.find(t=>t.id===tripId);if(!entry)throw missing();const stop=entry.trip.days.flatMap(d=>d.stops).find(s=>s.id===stopId);if(!stop)throw missing();requireActive(entry,stopId);if((stop.progress??(stop.status==='done'?'completed':'upcoming'))!==progress){stop.progress=progress;stop.progressUpdatedAt=new Date().toISOString();stop.progressUpdatedBy='manual';entry.revision++;entry.updatedAt=stop.progressUpdatedAt;}return {progress:stop.progress??progress,progressUpdatedAt:stop.progressUpdatedAt||'',progressUpdatedBy:stop.progressUpdatedBy||'',revision:entry.revision};});}
 function applyAssistantEdits(tripId,revision,edits){if(!Array.isArray(edits)||edits.length>6)throw Object.assign(new Error('单次最多调整 6 个节点'),{status:400});return mutate(state=>{const entry=state.trips.find(t=>t.id===tripId);if(!entry)throw missing();if(entry.revision!==revision)throw conflict();const draft=structuredClone(entry.trip),stops=new Map(draft.days.flatMap(d=>d.stops).map(s=>[s.id,s])),applied=[],now=new Date().toISOString();for(const edit of edits){if(!edit||typeof edit!=='object'||Array.isArray(edit))throw Object.assign(new Error('AI 修改格式不正确'),{status:400});const stop=stops.get(edit.stopId);if(stop)requireActive(entry,stop.id);if(!stop)throw Object.assign(new Error('AI 指向了不存在的行程节点'),{status:400});const changes=edit.changes??{},preparations=edit.preparations??[];if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Array.isArray(preparations)||preparations.length>30||Object.keys(changes).some(k=>!['progress','time','endTime','transport','description','tips'].includes(k)))throw Object.assign(new Error('AI 尝试修改未授权字段'),{status:400});const fields=[];for(const [key,value] of Object.entries(changes)){if(key==='progress'&&!['upcoming','completed','incomplete'].includes(value))throw Object.assign(new Error('AI 进度值不正确'),{status:400});if(key!=='progress'&&typeof value!=='string')throw Object.assign(new Error('AI 文本值不正确'),{status:400});if(stop[key]!==value){stop[key]=value;fields.push(key);if(key==='progress'){stop.progressUpdatedAt=now;stop.progressUpdatedBy='ai';}}}for(const item of preparations){if(!item||typeof item.id!=='string'||typeof item.done!=='boolean')throw Object.assign(new Error('AI 待办值不正确'),{status:400});const prep=stop.preparations?.find(p=>p.id===item.id);if(!prep)throw Object.assign(new Error('AI 指向了不存在的待办'),{status:400});if(prep.done!==item.done){prep.done=item.done;fields.push('准备事项：'+prep.title);}}if(fields.length)applied.push({stopId:stop.id,title:stop.title,fields});}if(applied.length){entry.trip=validateTrip(draft);entry.revision++;entry.updatedAt=now;}return {applied,revision:entry.revision,updatedAt:now};});}
 function manageTemplate(tripId, userId, siteOwner, action, revision) {
  function apply(state) {
   const entry = state.trips.find(t => t.id === tripId);
   if (!entry || access(entry,userId,siteOwner) !== 'owner') throw missing();
   const templates = state.templates ??= [];
   const index = templates.findIndex(template => template.tripId === tripId && template.ownerId === userId);
   const current = templates[index];
   if (action === 'read') return {revision:entry.revision, draft:snapshotTemplate(entry.trip), published:current&&!current.revoked ? templateView(current) : null};
   if (action === 'revoke') {
    if (current) { current.revoked=true; delete current.snapshot; }
    return {published:null};
   }
   if (revision !== entry.revision) throw conflict();
   const snapshot = snapshotTemplate(entry.trip);
   if (!snapshot.days.some(day => day.stops.length)) throw Object.assign(new Error('先添加至少一个行程地点'), {status:400});
   if (!current && templates.length >= 100) throw Object.assign(new Error('模板数量已达上限'), {status:400});
   const id=current&&!current.revoked?current.id:randomUUID();
   const template = {...current, id, tripId, ownerId:userId, snapshot, revoked:false};
   if (current) templates[index] = template;
   else templates.push(template);
   return {published:templateView(template)};
  }
  if (action === 'read') return readState().then(apply);
  return mutate(apply);
 }
 async function readTemplate(id) {
  const state = await readState();
  const template = state.templates?.find(item => item.id === id && !item.revoked);
  if (!template) throw missing();
  return templateView(template);
 }
 function useTemplate(id,userId,startDate) {
  if (!userId) throw Object.assign(new Error('请先登录个人账号'), {status:403});
  return mutate(state => {
   const template = state.templates?.find(item => item.id === id && !item.revoked);
   if (!template) throw missing();
   if (state.trips.length >= 100) throw Object.assign(new Error('最多保存 100 趟旅行'), {status:400});
   const trip = instantiateTemplate(template.snapshot,startDate);
   const entry = {id:randomUUID(),ownerId:userId,revision:0,updatedAt:new Date().toISOString(),trip};
   state.trips.push(entry);
   template.adopters ??= [];
   if (template.ownerId !== userId && !template.adopters.includes(userId)) template.adopters.push(userId);
   return {id:entry.id};
  });
 }
 return {guides:createGuides({readState,mutate,access,directory}),invites:createInvitations({readState,mutate,siteOwnerId}),list,read,assetLinked,readFor,participants,actorId,permission,ownedTripCount,shares,setShare,removeShare,removeSharesForUser,attachmentVisibleTo,save,create,select,remove,setRouteChoice,setGroupPreparation,setPreparation,setBookingUsed,setProgress,applyAssistantEdits,manageTemplate,readTemplate,useTemplate};
}

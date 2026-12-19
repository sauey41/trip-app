import {randomBytes,randomUUID} from 'node:crypto';

const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const missing=()=>fail(404,'邀请不存在、已过期或已被撤销。');
const alive=link=>link.expires>Date.now();
const active=state=>(state.invitations||[]).filter(alive);
const findTrip=(state,id)=>state.trips.find(t=>t.id===id)||missing();
const fields=user=>({id:user.id,displayName:user.displayName,username:user.username});
const members=(entry,fallback)=>[entry.ownerId||fallback,...(entry.shares||[]).map(g=>g.userId)];
const checkOwner=(entry,actor,fallback)=>{
 if((entry.ownerId||fallback)!==actor)fail(403,'仅行程创建者可以管理邀请。');
};

// Keep invitations and personal preferences outside trip objects returned by trip APIs.
// Record a pair once per trip, including old shares when upgrading an existing store.
export function rememberTrip(state,entry,owner,onlyActor){
 const people=members(entry,owner);
 if(people.length<2||onlyActor&&!people.includes(onlyActor))return;
 const dates=new Map(entry.shares.map(s=>[s.userId,s.updatedAt]));
 const history=state.companionHistory??={};
 function remember(a,b){
  const key=[a,b].sort().join(':');
  const pair=history[key]??={};
  pair[entry.id]??=[dates.get(a),dates.get(b)].filter(Boolean).sort().at(-1)||entry.updatedAt||new Date().toISOString();
 }
 if(onlyActor){
  for(const id of people)if(id!==onlyActor)remember(onlyActor,id);
 }else{
  for(const [i,a] of people.entries())for(const b of people.slice(i+1))remember(a,b);
 }
}
export function invalidateMember(state,tripId,userId){
 for(const link of active(state).filter(l=>l.tripId===tripId)){
  link.pending=link.pending.filter(p=>p!==userId);
  if(!link.blocked.includes(userId))link.blocked.push(userId);
 }
}
export function clearAccount(state,id){
 for(const key of Object.keys(state.companionHistory||{}))if(key.split(':').includes(id))delete state.companionHistory[key];
 if(state.companionPrefs)delete state.companionPrefs[id];
 for(const prefs of Object.values(state.companionPrefs||{}))delete prefs[id];
 for(const link of state.invitations||[])link.pending=link.pending.filter(p=>p!==id);
}
function listPeople(state,actor,fallback,users,includeHidden=false){
 for(const trip of state.trips)rememberTrip(state,trip,fallback,actor);
 return users.filter(u=>u.status==='active'&&u.id!==actor).flatMap(user=>{
  const dates=Object.values(state.companionHistory?.[[actor,user.id].sort().join(':')]||{});
  const pref=state.companionPrefs?.[actor]?.[user.id];
  if(!dates.length||(!includeHidden&&pref?.hidden))return [];
  return [{...fields(user),hidden:!!pref?.hidden,count:dates.length,last:dates.sort().at(-1),note:pref?.note||'',pinned:!!pref?.pinned}];
 }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.count-a.count||b.last.localeCompare(a.last));
}
function resolveLink(state,token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))missing();
 const link=active(state).find(l=>l.token===token)||missing();
 return {link,entry:findTrip(state,link.tripId)};
}
function status(entry,link,id,fallback){
 if(id&&members(entry,fallback).includes(id))return 'joined';
 if(link.blocked.includes(id))return 'denied';
 if(link.used>=link.limit)return 'full';
 if(link.pending.includes(id))return 'pending';
 return 'ready';
}
function admit(state,entry,link,id,fallback){
 if(status(entry,link,id,fallback)!=='ready')fail(409,'邀请已失效或人数已满。');
 (entry.shares??=[]).push({userId:id,permission:link.permission,updatedAt:new Date().toISOString()});
 link.used++;
 if(link.used>=link.limit)link.pending=[];
 for(const other of active(state))if(other.tripId===entry.id)other.pending=other.pending.filter(p=>p!==id);
 rememberTrip(state,entry,fallback);
 return {state:'joined',tripId:entry.id};
}

export function createInvitations({readState,mutate,siteOwnerId}){
 async function people(actor,users,includeHidden=false){
  return listPeople(await readState(),actor,await siteOwnerId(),users,includeHidden);
 }
 async function preference(actor,id,data,users){
  const fallback=await siteOwnerId();
  return mutate(state=>{
   const person=listPeople(state,actor,fallback,users,true).find(p=>p.id===id);
   if(!person)fail(404,'没有这位同行人。');
   const {note='',pinned=false,hidden=false}=data||{};
   if(typeof note!=='string'||[...note].length>32||/\p{Cc}/u.test(note)||typeof pinned!=='boolean'||typeof hidden!=='boolean')fail(400,'备注最多 32 个字。');
   const prefs=(state.companionPrefs??={})[actor]??={};
   prefs[id]=hidden?{hidden:true}:{pinned,note:note.trim()};
   return {ok:true};
  });
 }
 async function list(tripId,actor,users){
  const state=await readState(),fallback=await siteOwnerId(),entry=findTrip(state,tripId);
  checkOwner(entry,actor,fallback);
  const byId=new Map(users.filter(u=>u.status==='active').map(u=>[u.id,fields(u)]));
  const links=active(state).filter(link=>link.tripId===tripId).map(link=>({
   id:link.id,token:link.token,permission:link.permission,review:link.review,expires:link.expires,limit:link.limit,used:link.used,
   pending:link.pending.filter(id=>!members(entry,fallback).includes(id)).map(id=>byId.get(id)).filter(Boolean)
  }));
  return {links,companions:listPeople(state,actor,fallback,users)};
 }
 async function create(tripId,actor,data){
  const fallback=await siteOwnerId();
  return mutate(state=>{
   const entry=findTrip(state,tripId);checkOwner(entry,actor,fallback);
   const {days=7,limit=2,review=true,permission='view'}=data||{};
   if(![1,7,30].includes(days)||!Number.isInteger(limit)||limit<1||limit>99||typeof review!=='boolean'||!['view','edit'].includes(permission))fail(400,'请检查邀请天数、人数和权限。');
   state.invitations=active(state);
   if(state.invitations.filter(l=>l.tripId===tripId).length>=10)fail(409,'最多保留 10 条有效邀请，请先撤销旧链接。');
   const link={id:randomUUID(),tripId,token:randomBytes(32).toString('hex'),expires:Date.now()+days*86400000,limit,review,permission,used:0,pending:[],blocked:[]};
   state.invitations.push(link);
   return {id:link.id};
  });
 }
 async function manage(tripId,actor,id,action,target){
  const fallback=await siteOwnerId();
  return mutate(state=>{
   const entry=findTrip(state,tripId);checkOwner(entry,actor,fallback);
   const link=active(state).find(l=>l.tripId===tripId&&l.id===id)||missing();
   if(action==='revoke'){
    state.invitations=active(state).filter(l=>l!==link);
    return {ok:true};
   }
   if(!['approve','reject'].includes(action)||!link.pending.includes(target))fail(409,'该申请已处理或名额已满。');
   link.pending=link.pending.filter(p=>p!==target);
   if(action==='reject'){link.blocked.push(target);return {ok:true};}
   return admit(state,entry,link,target,fallback);
  });
 }
 async function preview(token,id,users){
  const {link,entry}=resolveLink(await readState(),token),fallback=await siteOwnerId();
  const state=status(entry,link,id,fallback);
  if(state==='denied')return {state};
  const {title,startDate,endDate}=entry.trip;
  const inviter=users.find(u=>u.id===(entry.ownerId||fallback));
  return {state,title,startDate,endDate,inviter:inviter?.displayName||'旅行创建者',count:members(entry,fallback).length,
    review:link.review,permission:link.permission,expires:link.expires,tripId:state==='joined'?entry.id:undefined};
 }
 async function accept(token,id){
  const fallback=await siteOwnerId();
  return mutate(state=>{
   const {link,entry}=resolveLink(state,token);
   const current=status(entry,link,id,fallback);
   if(current==='joined')return {state:current,tripId:entry.id};
   if(current==='denied')fail(403,'无法通过这条邀请加入。');
   if(current==='full')fail(409,'这条邀请的名额已满。');
   if(link.review){
    if(current!=='pending')link.pending.push(id);
    return {state:'pending'};
   }
   return admit(state,entry,link,id,fallback);
  });
 }
 return {people,preference,list,create,manage,preview,accept};
}

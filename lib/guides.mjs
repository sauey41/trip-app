import {randomUUID} from 'node:crypto';
import {instantiateTemplate} from './trip-templates.mjs';
import {buildGuide,invalid} from './guide-filter.mjs';
import {guideMedia} from './guide-media.mjs';

const examples=[
 ['snow','北海道','雪景与运河','otaru',[
  ['美瑛',['美瑛圣诞树','青池','白须瀑布']],
  ['小樽',['小樽运河','小樽寿司屋通|午餐','小樽音乐盒堂','堺町通|逛店']],
  ['札幌',['札幌钟楼','大通公园','狸小路商店街|逛店','元祖札幌拉面横丁|晚餐']]
 ]],
 ['osaka','大阪','街巷寻味','namba',[
  ['大阪',['大阪城公园','黑门市场|午餐','道顿堀','心斋桥筋商店街|逛店']],
  ['大阪',['中之岛公园','大阪市中央公会堂','天神桥筋商店街|逛店','梅田蓝天大厦']]
 ]],
 ['tokyo','东京','下町散步','tokyo',[
  ['东京',['浅草寺','仲见世商店街|逛店','浅草横町|午餐','隅田公园','东京晴空塔']]
 ]]
].map(([id,destination,style,cover,days])=>({id,destination,style,cover,sample:true,
 days:days.map(([city,places])=>({city,stops:places.map(text=>{
  const [name,type='景点']=text.split('|');
  return {name,type,photos:[],url:''};
 })}))}));
const styles=['自由行','城市漫步','自然风光','美食之旅','自驾游','亲子游'];
const missing=()=>invalid('攻略不存在或已撤下。',404);
const lookup=(state,id)=>{
 const guide=examples.find(g=>g.id===id)||state.guides?.find(g=>g.id===id);
 if(!guide)throw missing();
 return guide;
};
function summary(g){
 const points=g.days.flatMap(d=>d.stops);
 const cover=points.flatMap(s=>s.photos)[0]?.key;
 return {id:g.id,destination:g.destination,style:g.style,sample:!!g.sample,
  image:cover?'/api/guides/'+g.id+'/photos/'+cover:g.cover?'/assets/places/'+g.cover+'.jpg':'',
  count:g.days.length,total:points.length,meals:points.filter(s=>!['景点','逛店'].includes(s.type)).length,
  cities:[...new Set(g.days.map(d=>d.city).filter(Boolean))],places:points.map(s=>s.name),copies:g.adopters?.length||0};
}
// Use a projection, never expose the document, account, source identifiers or media paths.
function publicGuide(g){
 return {...summary(g),days:g.days.map(d=>({city:d.city,stops:d.stops.map(s=>({
  name:s.name,type:s.type,url:s.url,photos:s.photos.map(p=>'/api/guides/'+g.id+'/photos/'+p.key)
 }))}))};
}
function asTrip(g,startDate){
 const days=g.days.map(d=>({id:randomUUID(),date:'',city:d.city||g.destination,routeGroups:[],
  stops:d.stops.map(s=>({id:randomUUID(),title:s.name,kind:s.type==='景点'?'walk':s.type==='逛店'?'shopping':'food',
   status:'planned',description:s.type==='景点'?'':s.type,location:[d.city,s.name].filter(Boolean).join(' '),
   url:s.url,preparations:[],extensions:[],photos:s.photos.map(p=>({id:p.file,name:'参考图.'+p.file.split('.').at(-1)}))}))
 }));
 const trip=instantiateTemplate({title:g.destination+' · '+g.style,cityTo:g.destination,days,offsets:days.map((_,i)=>i)},startDate);
 trip.travelers='人数待定';
 trip.subtitle='';
 trip.cityFrom='';
 return trip;
}

export function createGuides({readState,mutate,access,directory}){
 const media=guideMedia(directory),jobs=new Map();
 const owned=(state,id,user)=>{
  const entry=state.trips.find(t=>t.id===id);
  if(!entry||!user.id||access(entry,user.id,user.owner)!=='owner')throw invalid('只有旅行创建者可以发布攻略。',403);
  return entry;
 };
 const current=(state,id)=>state.guides?.find(g=>g.tripId===id);
 async function status(id,user){
  const state=await readState();
  const entry=owned(state,id,user),guide=current(state,id);
  return {published:guide?summary(guide):null,changed:!!guide&&entry.revision!==guide.revision,styles};
 }
 async function start(id,user,ai){
  const state=await readState(),entry=owned(state,id,user);
  const now=Date.now();
  for(const [key,item] of jobs)if(item.expires<now)jobs.delete(key);
  const pending=[...jobs.values()].find(j=>j.user===user.id&&j.tripId===id&&j.revision===entry.revision&&!j.error&&!j.publishing&&j.version===current(state,id)?.version);
  if(pending)return {job:pending.id};
  if([...jobs.values()].some(j=>j.user===user.id&&now-j.started<15000)||jobs.size>=60||[...jobs.values()].filter(j=>j.running).length>=4)
   throw invalid('正在整理其他攻略，请稍后再试。',429);
  if(!(await ai.settings()).configured)throw invalid('请先由管理员在后台配置 MiMo。未审核的行程不会公开。',503);
  const job={id:randomUUID(),user:user.id,tripId:id,revision:entry.revision,version:current(state,id)?.version,started:now,expires:now+30*60000,running:true};
  jobs.set(job.id,job);
  void (async()=>{
   try{
    const draft=await buildGuide(entry.trip,ai,(done,total)=>{job.done=done;job.total=total;});
    await media.eligible(entry.trip,id,user.id,draft.days);
    job.draft=draft;
   }catch(e){job.error=e.status?e.message:'整理失败，请稍后再试。原行程不会公开。';}
   finally{job.running=false;}
  })();
  return {job:job.id};
 }
 function getJob(id,user,token){
  const job=jobs.get(token);
  if(!job||job.user!==user.id||job.tripId!==id||job.expires<Date.now())throw invalid('这份预览已过期，请重新整理。',410);
  return job;
 }
 async function poll(id,user,token){
  const job=getJob(id,user,token);
  if(job.running)return {running:true,done:job.done,total:job.total};
  if(job.error)throw invalid(job.error,422);
  const entry=owned(await readState(),id,user);
  if(entry.revision!==job.revision)throw invalid('原行程已更新，请重新整理。',409);
  return {draft:job.draft};
 }
 async function publish(id,user,data){
  const job=getJob(id,user,data.job);
  if(!job.draft||job.publishing||data.confirm!==true||!styles.includes(data.style)||!Array.isArray(data.keep))throw invalid('请先核对公开版并确认发布。');
  const selection=new Map(data.keep.map(row=>[row?.key,row]));
  const days=[],created=[];
  job.publishing=true;
  try{
   for(const day of job.draft.days){
    const stops=[];
    for(const stop of day.stops){
     const choice=selection.get(stop.key);
     if(!choice)continue;
     const photos=[];
     for(const [index,photo] of stop.photos.entries()){
      if(!Array.isArray(choice.photos)||!choice.photos.includes(index))continue;
      if(created.length>=12)throw invalid('每篇攻略最多公开 12 张参考图。');
      photos.push({key:randomUUID(),file:await media.save(photo,created)});
     }
     stops.push({name:stop.name,type:stop.type,url:choice.link===true?stop.url:'',photos});
    }
    if(stops.length)days.push({city:day.city,stops});
   }
   if(!days.length)throw invalid('至少保留一个地点。');
   const result=await mutate(state=>{
    const entry=owned(state,id,user),prev=current(state,id);
    if(entry.revision!==job.revision||prev?.version!==job.version)throw invalid('行程或公开版已更新，请重新整理后再发布。',409);
    const guide={id:prev?.id||randomUUID(),tripId:id,version:randomUUID(),revision:entry.revision,adopters:prev?.adopters||[],
     destination:job.draft.destination,style:data.style,days};
    asTrip(guide,'');
    state.guides=[guide,...(state.guides||[]).filter(g=>g.tripId!==id)];
    return summary(guide);
   });
   jobs.delete(job.id);
   return result;
  }catch(error){await media.discard(created);throw error;}
  finally{job.publishing=false;}
 }
 async function remove(id,user){
  return mutate(state=>{
   owned(state,id,user);
   state.guides=(state.guides||[]).filter(g=>g.tripId!==id);
   for(const [token,job] of jobs)if(job.tripId===id)jobs.delete(token);
   return {ok:true};
  });
 }
 async function use(id,user,startDate=''){
  if(!user.id)throw invalid('请先登录个人账号。',403);
  return mutate(state=>{
   const g=lookup(state,id);
   if(state.trips.length>=100)throw invalid('旅行数量已达上限。');
   const trip=asTrip(g,startDate);
   const entry={id:randomUUID(),ownerId:user.id,revision:0,updatedAt:new Date().toISOString(),trip};
   state.trips.push(entry);
   const source=state.trips.find(t=>t.id===g.tripId);
   if(source&&access(source,user.id,user.owner)!=='owner'&&!g.adopters.includes(user.id))g.adopters.push(user.id);
   return {id:entry.id};
  });
 }
 async function image(id,key){
  const g=lookup(await readState(),id);
  const item=g.days.flatMap(d=>d.stops).flatMap(s=>s.photos).find(p=>p.key===key);
  if(!item)throw missing();
  return {bytes:await media.read(item.file),type:item.file.endsWith('.png')?'image/png':'image/jpeg'};
 }
 return {start,poll,status,publish,remove,use,image,
  list:async()=>[...((await readState()).guides||[]),...examples].map(summary),
  read:async id=>publicGuide(lookup(await readState(),id))};
}

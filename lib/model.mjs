import {organizeCollections} from './collections.mjs';
import {googlePlaceLink} from '../public/place-links.js';
import {normalizeTheme} from './theme.mjs';
export const emptyTrip=()=>({schemaVersion:1,title:'我的旅行',subtitle:'把每一天，安排成喜欢的样子。',cityFrom:'My',cityTo:'Trip',startDate:'',endDate:'',travelers:'2 人',notice:'',days:[],bookings:[],tickets:[],checklist:[],notes:[]});
export class ValidationError extends Error{}
const fail=m=>{throw new ValidationError(m);};
const obj=v=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('内容格式不正确');return v;};
const str=(v,max=4000)=>{if(v===undefined)return '';if(typeof v!=='string'||v.length>max)fail(`文本必须为字符串且不超过 ${max} 字`);return v.trim();};
const required=v=>{const s=str(v,180);if(!s)fail('标题不能为空');return s;};
const date=v=>{const s=str(v,10);if(s&&(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s+'T12:00:00Z'))||new Date(s+'T12:00:00Z').toISOString().slice(0,10)!==s))fail('日期格式不正确');return s;};
const time=v=>{const s=str(v,5);if(s&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))fail('时间格式不正确');return s;};
const timestamp=v=>{const s=str(v,40);if(s&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)||!Number.isFinite(Date.parse(s))))fail('进度更新时间格式不正确');return s;};
const list=(v,max,fn)=>{if(!Array.isArray(v)||v.length>max)fail(`列表最多 ${max} 项`);return v.map(x=>fn(obj(x)));};
const choice=(v,values)=>{if(!values.includes(v))fail('选项不正确');return v;};
const url=v=>{const s=str(v,2048);if(s){try{if(!['http:','https:'].includes(new URL(s).protocol))fail('链接只支持 HTTP/HTTPS');}catch{fail('链接格式不正确');}}return s;};
const id=v=>{const s=str(v,100);if(!/^[a-zA-Z0-9_-]+$/.test(s))fail('记录编号不正确');return s;};
const attachment=v=>{if(!v)return null;obj(v);const name=str(v.name,180),asset=str(v.id,80);if(!/^[a-f0-9-]{36}\.(pdf|png|jpg)$/.test(asset)||!name)fail('附件格式不正确');return {id:asset,name};};
const photo=v=>{const asset=attachment(v);if(!asset||asset.id.endsWith('.pdf'))fail('图片参考只支持图片');return {...asset,caption:str(v.caption,300)};};
const privacy=b=>{const ownerId=str(b.ownerId,80);if(ownerId&&ownerId!=='legacy-owner'&&!/^[a-f0-9-]{36}$/.test(ownerId))fail('资料所有者格式不正确');const visibility=choice(b.visibility??'private',['private','selected','trip']);if(b.visibleTo!==undefined&&(!Array.isArray(b.visibleTo)||b.visibleTo.length>100||b.visibleTo.some(v=>typeof v!=='string'||!/^[a-f0-9-]{36}$/.test(v))))fail('资料可见成员格式不正确');return {ownerId,visibility,visibleTo:[...new Set(b.visibleTo||[])]};};
const preparation=p=>{const detail=str(p.detail,1000);return {id:id(p.id),title:required(p.title),done:p.done===true,...(detail?{detail}:{}),...decisionLinks(p)};};
const decisionLink=value=>{const title=required(value.title),href=url(value.url);if(!href)fail('选择前参考链接不能为空');return {title,url:href};};
const decisionLinks=value=>value.decisionLinks===undefined?{}:{decisionLinks:list(value.decisionLinks,8,decisionLink)};
const routeGroup=g=>({id:id(g.id),...decisionLinks(g),preparations:list(g.preparations??[],30,preparation),title:required(g.title),time:time(g.time),...(g.timeLabel?{timeLabel:str(g.timeLabel,80)}:{}),kind:choice(g.kind??'choice',['choice','optional']),mergeNote:str(g.mergeNote,500),selectedOptionId:str(g.selectedOptionId,100),choiceUpdatedAt:timestamp(g.choiceUpdatedAt),choiceUpdatedBy:str(g.choiceUpdatedBy,80),choiceLog:list(g.choiceLog??[],100,c=>({optionId:str(c.optionId,100),label:str(c.label,180),at:timestamp(c.at),by:str(c.by,80)})),options:list(g.options,6,o=>{if(!Array.isArray(o.stopIds)||o.stopIds.length>60)fail('一个方案最多包含 60 个节点');return {id:id(o.id),title:required(o.title),condition:str(o.condition,1000),stopIds:o.stopIds.map(id)};})});
function stopResources(values){
 if(values===undefined)return {};
 if(!Array.isArray(values)||values.length>3||values.some(value=>!['map','reference','photos'].includes(value)))fail('辅助按钮设置格式不正确');
 return values.length?{hiddenResources:[...new Set(values)]}:{};
}
function resourceLabels(values){
 if(values===undefined)return {};
 const labels=list(values,100,item=>{
  const type=choice(item.type,['map','reference']),href=type==='map'?googlePlaceLink(str(item.url,2048)):url(item.url);
  if(!href)fail('辅助按钮的网址无效');
  return {type,url:href,title:required(item.title)};
 });
 return labels.length?{resourceLabels:labels}:{};
}
function scheduleOffsets(value){
 if(!Array.isArray(value)||value.length!==4||value.some(v=>!Number.isInteger(v)||v<0||v>1440)||value[0]>value[1]||value[2]>value[3]||value[0]>value[2]||value[1]>value[3])fail('弹性时间范围不正确');
 return value;
}
function flexibleTiming(value){
 if(!value)return {};
 obj(value);
 const label=str(value.label,180);if(!label)fail('请填写弹性时间说明');
 const timing={label};
 if(value.anchor){timing.anchor=id(value.anchor);timing.offsets=scheduleOffsets(value.offsets);}
 if(value.variant){timing.variant={optionId:id(value.variant.optionId),offsets:scheduleOffsets(value.variant.offsets),label:str(value.variant.label,180)};}
 if(value.routes!==undefined)timing.routes=list(value.routes,6,row=>({fromStopId:id(row.fromStopId),transport:str(row.transport,1000)}));
 if(value.deadline)timing.deadline=time(value.deadline);
 if(value.requireWindow===true)timing.requireWindow=true;
 return {timing};
}
function scheduleInputs(value){
 if(value===undefined)return {};
 return {scheduleInputs:list(value,6,row=>({key:id(row.key),title:required(row.title)}))};
}
function travelEstimate(value){
 if(!value)return null;
 if(!Number.isInteger(value.minutes)||value.minutes<1||value.minutes>1440)fail('预计路程时间不正确');
 return {from:str(value.from,300),to:str(value.to,300),transport:str(value.transport),
  mode:choice(value.mode,['自驾','打车','步行','地铁','列车','巴士','缆车','乘船','公共交通']),minutes:value.minutes};
}
export function validateTrip(input){const t=organizeCollections(obj(input));if(t.schemaVersion!==1)fail('不支持的备份版本');
 let appearance;try{appearance=normalizeTheme(t.appearance);}catch(error){fail(error.message);}
 const result={schemaVersion:1,appearance,title:required(t.title),subtitle:str(t.subtitle,300),cityFrom:str(t.cityFrom,80),cityTo:str(t.cityTo,80),startDate:date(t.startDate),endDate:date(t.endDate),travelers:str(t.travelers,80),notice:str(t.notice),
 days:list(t.days,60,d=>({id:id(d.id),...scheduleInputs(d.scheduleInputs),demo:d.demo===true,routeGroups:list(d.routeGroups??[],12,routeGroup),date:date(d.date),city:required(d.city),cityEn:str(d.cityEn,150),theme:str(d.theme,180),intro:str(d.intro),stops:list(d.stops,200,s=>({id:id(s.id),...(s.departureLocation?{departureLocation:str(s.departureLocation,300)}:{}),...stopResources(s.hiddenResources),...resourceLabels(s.resourceLabels),...flexibleTiming(s.timing),...(s.noAutoNavigation===true?{noAutoNavigation:true}:{}),time:time(s.time),endTime:time(s.endTime),title:required(s.title),titleEn:str(s.titleEn,200),kind:choice(s.kind,['walk','transport','flight','hotel','food','shopping','event','museum']),status:choice(s.status,['planned','confirmed','optional','done']),progress:choice(s.progress==='active'?'upcoming':s.progress??(s.status==='done'?'completed':'upcoming'),['upcoming','completed','incomplete']),progressUpdatedAt:timestamp(s.progressUpdatedAt),progressUpdatedBy:choice(s.progressUpdatedBy??'', ['','manual','admin','ai']),layout:choice(s.layout??'standard',['standard','area']),shops:list(s.shops??[],40,shop=>({name:required(shop.name),detail:str(shop.detail,1000),location:str(shop.location,300),tag:str(shop.tag,30)})),description:str(s.description,10000),transport:str(s.transport),...(s.travelEstimate?{travelEstimate:travelEstimate(s.travelEstimate)}:{}),tips:str(s.tips,10000),alternative:str(s.alternative),extensions:list(s.extensions??[],30,e=>({id:id(e.id),title:required(e.title),body:str(e.body,10000)})),location:str(s.location,300),mapLink:googlePlaceLink(str(s.mapLink,2048)),url:url(s.url),cost:str(s.cost,100),source:str(s.source,100),preparations:list(s.preparations??[],30,p=>({id:id(p.id),title:required(p.title),done:p.done===true})),photos:list(s.photos??[],20,photo)}))})),
 bookings:list(t.bookings,200,b=>({...privacy(b),id:id(b.id),title:required(b.title),kind:choice(b.kind,['food','visit','service','other']),date:date(b.date),endDate:date(b.endDate),time:time(b.time),status:choice(b.status,['pending','confirmed','cancelled']),used:b.used===true,reference:str(b.reference,180),location:str(b.location,300),cost:str(b.cost,100),notes:str(b.notes,10000),url:url(b.url),attachment:attachment(b.attachment)})),
 tickets:list(t.tickets,200,b=>({...privacy(b),id:id(b.id),title:required(b.title),kind:choice(b.kind,['flight','transport','hotel','admission']),date:date(b.date),endDate:date(b.endDate),time:time(b.time),status:choice(b.status,['pending','confirmed','cancelled']),reference:str(b.reference,180),location:str(b.location,300),cost:str(b.cost,100),notes:str(b.notes,10000),url:url(b.url),attachment:attachment(b.attachment)})),
 checklist:list(t.checklist,300,c=>({id:id(c.id),title:required(c.title),group:str(c.group,100),done:c.done===true,notes:str(c.notes)})),
 notes:list(t.notes,100,n=>({id:id(n.id),title:required(n.title),body:str(n.body,20000),url:url(n.url)}))};
 if(result.startDate&&result.endDate&&result.startDate>result.endDate)fail('结束日期不能早于开始日期');
 for(const day of result.days){const stops=new Set(day.stops.map(s=>s.id)),assigned=new Set();for(const group of day.routeGroups){if(group.options.length<2)fail('分支行程至少需要两个方案');if(group.selectedOptionId&&!group.options.some(o=>o.id===group.selectedOptionId))fail('采用的方案不存在');let count=0;for(const option of group.options)for(const stopId of option.stopIds){if(!stops.has(stopId))fail('分支引用了当天不存在的节点');if(assigned.has(stopId))fail('同一节点不能属于多个方案；共同安排应放在分支外');assigned.add(stopId);count++;}if(!count)fail('分支至少需要包含一个行程节点');}}
 const ids=[...result.days.flatMap(d=>d.routeGroups.flatMap(g=>[g,...g.options,...g.preparations])),...result.days,...result.days.flatMap(d=>d.stops),...result.days.flatMap(d=>d.stops.flatMap(s=>[...s.preparations,...s.extensions])),...result.bookings,...result.tickets,...result.checklist,...result.notes].map(x=>x.id);if(new Set(ids).size!==ids.length)fail('记录编号重复');return result;}

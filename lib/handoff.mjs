import {randomUUID} from 'node:crypto';
import {emptyTrip,validateTrip} from './model.mjs';
import {applyTaggedSections} from './tagged-sections.mjs';

const fail=message=>{throw Object.assign(new Error('旅行交接稿：'+message),{status:400});};
const tidy=value=>String(value||'').replace(/[\u200b\ufeff]/g,'').trim().replace(/^#+\s*/, '').replace(/\*\*/g,'');
const comparable=value=>tidy(value).replace(/（[^（）]*）\s*$/,'').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
const validTime=value=>!value||/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const nodeLine=/^(?:\d{1,2}:[0-5]\d(?:\s*[-–—至]\s*\d{1,2}:[0-5]\d)?|待定)\s*[｜|]\s*\S/;

// The text markers carry structure; model summarization must never decide which
// parallel option owns a node, or turn a retrospective appendix into live tasks.
export function parseHandoff(source){
 const lines=String(source||'').replace(/\r\n?/g,'\n').split('\n');
 if(!lines.some(line=>/^【旅行交接稿\s+v1】$/i.test(tidy(line))))return null;
 const result={meta:{},days:[],privateSource:'',classificationSource:''};
 let day,group,option,node,section='header',privateLines=[],bodyLines=[],lineNo=0;
 const endNode=()=>{node=null;};
 for(const raw of lines){lineNo++;const line=tidy(raw).replace(/(\d)：(?=\d{2}(?:\s|[—–至｜|\-]|$))/g,'$1:');if(!line)continue;
  if(/^【行程正文】$/.test(line)){if(section!=='header')fail('行程正文只能出现一次。');section='body';continue;}
  if(/^【行程正文结束】$/.test(line)){if(group)fail('请用【结束分支】结束当前分支。');section='appendix';endNode();continue;}
  if(/^【私人资料】$/.test(line)){if(group)fail('请先结束分支。');section='private';endNode();continue;}
  if(/^【回顾与参考附录】$/.test(line)){section='appendix';endNode();continue;}
  if(section==='header'){const pair=/^([^：:]{1,20})[：:]\s*(.*)$/.exec(line);if(pair)result.meta[pair[1]]=pair[2];continue;}
  if(section==='private'){privateLines.push(raw);continue;}
  if(section!=='body')continue;
  if(/^【(?:私[人密]|回顾|行程正文结束)/.test(line))fail('第 '+lineNo+' 行标记无法识别，请核对【行程正文结束】与【私人资料】。');
  const date=/^【日期\s*[｜|]\s*(\d{4}-\d{2}-\d{2})\s*[｜|]\s*([^】]+)】$/.exec(line);
  if(date){if(group)fail('分支不能跨天，请先结束分支。');if(!validDate(date[1]))fail('日期无效。');if(result.days.some(d=>d.date===date[1]))fail('同一天请集中在一个日期标题下。');day={date:date[1],city:date[2].trim(),nodes:[],groups:[]};result.days.push(day);endNode();bodyLines.push(`${date[1].slice(0,4)}年${Number(date[1].slice(5,7))}月${Number(date[1].slice(8))}日｜${day.city}`);continue;}
  const dayField=/^(当日主题|当日说明)[：:]\s*(.*)$/.exec(line);
  if(dayField&&day&&!node&&!group){day[dayField[1]==='当日主题'?'theme':'intro']=dayField[2];continue;}
  const branch=/^【(分支|可选分支)\s*[｜|]\s*([^】]+)】$/.exec(line);
  if(branch){if(!day||group)fail('分支应位于某一天内，且不能嵌套。');group={id:randomUUID(),title:branch[2].trim(),time:'',kind:branch[1]==='可选分支'?'optional':'choice',mergeNote:'',preparations:[],selectedOptionId:'',options:[]};day.groups.push(group);option=null;endNode();continue;}
  const plan=/^【方案\s*[｜|]\s*([^｜|】]+)\s*[｜|]\s*([^】]+)】$/.exec(line);
  if(plan){if(!group)fail('方案必须位于分支内。');const label=plan[1].trim();if(group.options.some(o=>o.label===label))fail('同一分支的方案编号不能重复。');option={id:randomUUID(),label,title:`${label} · ${plan[2].trim()}`,condition:'',nodes:[]};group.options.push(option);endNode();continue;}
  if(/^【结束分支】$/.test(line)){if(!group)fail('出现了多余的结束分支标记。');if(group.options.length<2||!group.options.some(o=>o.nodes.length))fail('每个分支至少两个方案，且至少一个方案包含节点。');group=null;option=null;endNode();continue;}
  if(/^【共同主线】$/.test(line)){if(group)fail('请先用【结束分支】关闭分支，再回到共同主线。');endNode();continue;}
  if(/^【(?:日期|方案|分支|可选分支|结束分支|共同主线)/.test(line))fail('第 '+lineNo+' 行标记格式有误，请按示例填写。');
  if(group&&!option){
   const detail=/^确认提示[：:]\s*(.+)$/.exec(line);
   if(detail){
    const target=group.preparations.at(-1);
    if(!target)fail('确认提示应紧跟对应的确认事项。');
    target.detail=detail[1];continue;
   }
   const link=/^(选择前参考|确认项参考)[：:]\s*([^｜|]+)[｜|]\s*(https?:\/\/\S+)$/i.exec(line);
   if(link){
    const target=link[1]==='确认项参考'?group.preparations.at(-1):group;
    if(!target)fail('「确认项参考」应紧跟对应的确认事项。');
    (target.decisionLinks??=[]).push({title:link[2].trim(),url:link[3]});continue;
   }
   if(/^(选择前参考|确认项参考)[：:]/.test(line))fail('选择前参考请按「名称｜链接」填写。');
   const meta=/^(选择时间|汇合说明|选择前确认)[：:]\s*(.*)$/.exec(line);if(meta){if(meta[1]==='选择时间'){const clock=/(\d{1,2}:[0-5]\d)/.exec(meta[2])?.[1]||'';group.time=clock?clock.padStart(5,'0'):'';if(!validTime(group.time))fail('选择时间应为 HH:MM。');if(meta[2]!==group.time)group.timingNote='选择时机：'+meta[2];}if(meta[1]==='汇合说明')group.mergeNote=meta[2];if(meta[1]==='选择前确认'&&meta[2])group.preparations.push({id:randomUUID(),title:meta[2],done:false});continue;}const check=/^[-•]?\s*(?:\[[ xX]\]|[☐□])\s*(.+)$/.exec(line);if(check){group.preparations.push({id:randomUUID(),title:check[1],done:false});continue;}fail('分支内的时间节点应放在【方案｜编号｜名称】之后。');}
  if(option&&!node&&/^适用条件[：:]/.test(line)){option.condition=line.replace(/^适用条件[：:]\s*/,'');continue;}
  if(/^\d{1,2}[:：]\d/.test(line)&&(!nodeLine.test(line)||/^(?:\d{1,2}:\d{2}\s*[-–—至]\s*)?(?:2[4-9]|[3-9]\d):/.test(line)))fail('第 '+lineNo+' 行时间有误，应为 HH:MM–HH:MM｜地点。');
  if(nodeLine.test(line)){if(!day)fail('节点前缺少日期。');node={lines:[line],option};day.nodes.push(node);if(option)option.nodes.push(node);bodyLines.push(line);continue;}
  if(!node&&day&&/^【扩展\s*[｜|]/.test(line))node=day.nodes.findLast(n=>!n.option);
  if(/^(?:票券|预订|预定)\s*[｜|]/.test(line))fail('第 '+lineNo+' 行的订单应移至【私人资料】下。');
  if(node){node.lines.push(raw);bodyLines.push(raw);}
  else if(day&&line&&!/^【/.test(line))bodyLines.push(raw);
 }
 if(group)fail('缺少【结束分支】。');
 if(result.days.some((d,i)=>i&&d.date<result.days[i-1].date))fail('请按先后顺序填写日期。');
 if(!result.days.length||!result.days.some(d=>d.nodes.length))fail('未找到带日期的时间节点。');
 const parsed=privateRows(privateLines.join('\n'));
 result.privateSource=parsed.free.trim();result.records=parsed.records;
 result.classificationSource=[result.meta['旅行名称']||'旅行交接稿',...bodyLines].join('\n');
 for(const field of ['旅行开始','旅行结束'])if(result.meta[field]&&!validDate(result.meta[field]))fail(field+'无效。');
 if(result.meta['旅行开始']>result.days[0].date||result.meta['旅行结束']<result.days.at(-1).date)fail('正文日期超出旅行起止范围，请核对日期。');
 return result;
}

export function applyHandoffStructure(trip,handoff){
 let recovered=0;
 const days=handoff.days.map(sourceDay=>{
  const old=trip.days.find(d=>d.date===sourceDay.date),pool=old?.stops||[],used=new Set();
  const day={id:old?.id||randomUUID(),date:sourceDay.date,city:sourceDay.city.replace(/\s*[（(]DAY\s*\d+[)）]\s*$/i,''),cityEn:'',theme:sourceDay.theme||old?.theme||'',intro:sourceDay.intro||old?.intro||'',demo:false,stops:[],routeGroups:[]};
  for(const node of sourceDay.nodes){
   const heading=node.lines[0].split(/[｜|]/).slice(1).join('｜'),time=/^(\d{1,2}):([0-5]\d)/.exec(node.lines[0]),clock=time?`${time[1].padStart(2,'0')}:${time[2]}`:'';
   const key=comparable(heading),candidates=pool.filter(s=>!used.has(s.id)&&s.time===clock);
   let candidate=candidates.find(s=>comparable(s.title)===key)||candidates.find(s=>{const other=comparable(s.title);return other.length>=3&&(key.includes(other)||other.includes(key));});
   if(candidate)used.add(candidate.id);
   // Empty tagged fields are intentional, including an empty preparation list.
   const enriched=candidate?{...structuredClone(candidate),mapLink:'',endTime:'',description:'',transport:'',tips:'',alternative:'',location:'',url:'',cost:'',preparations:[],extensions:[],shops:[],layout:'standard'}:null;
   const draft={...emptyTrip(),startDate:sourceDay.date,cityTo:sourceDay.city,days:[{...day,stops:enriched?[enriched]:[]}]};
   const dateText=`${sourceDay.date.slice(0,4)}年${Number(sourceDay.date.slice(5,7))}月${Number(sourceDay.date.slice(8))}日｜${sourceDay.city}`;
   const stats=applyTaggedSections(draft,[dateText,...node.lines].join('\n'),{structured:true});recovered+=stats.recovered;
   const stop=draft.days[0].stops[0];if(!stop)fail('无法恢复节点：'+heading);
   if(/^(?:待定|未定|待确认|待补充|以.+为准)(?:[：:]|$)/.test(stop.location))stop.location='';
   // Keep source text available when a uniquely matched MiMo suggestion is used.
   const sameHeading=candidates.filter(s=>comparable(s.title)===key);
   if(candidate&&sameHeading.length===1&&sameHeading[0].id===candidate.id){
    {
     const field='tips',label='提醒';
     const original=stop[field]?.trim(),suggestion=candidate[field]?.trim();
     if(original&&suggestion&&original!==suggestion&&stop.extensions.length<30){
      stop.extensions.push({id:randomUUID(),title:'原稿'+label,body:original});
      stop[field]=suggestion;
     }
    }
   }
   if(node.option)stop.status=stop.status==='confirmed'?'confirmed':'optional';
   node.stopId=stop.id;day.stops.push(stop);
  }
  day.routeGroups=sourceDay.groups.map(g=>({...g,mergeNote:[g.timingNote,g.mergeNote].filter(Boolean).join('\n'),options:g.options.map(o=>({id:o.id,title:o.title,condition:o.condition,stopIds:o.nodes.map(n=>n.stopId)}))}));
  return day;
 });
 trip.days=days;
 const fields={'旅行名称':'title','目的地':'cityTo','出发地':'cityFrom','出行人数':'travelers','旅行开始':'startDate','旅行结束':'endDate'};
 for(const [source,target] of Object.entries(fields))if(handoff.meta[source])trip[target]=handoff.meta[source];
 if(!handoff.meta['旅行开始'])trip.startDate=days[0].date;
 if(!handoff.meta['旅行结束'])trip.endDate=days.at(-1).date;
 if(!handoff.meta['目的地']&&trip.cityTo==='Trip')trip.cityTo=days[0].city.slice(0,80);
 if(!handoff.meta['出发地']&&trip.cityFrom==='My')trip.cityFrom='';
 for(const row of handoff.records||[])trip[row.collection].push(row.record);
 return {recovered,groups:days.reduce((sum,d)=>sum+d.routeGroups.length,0)};
}


// Structured private rows are parsed separately and never sent for model classification.
function privateRows(source){
 const kinds={'预订':{'餐厅':'food','参观':'visit','服务':'service','其他':'other'},'票券':{'机票':'flight','车票':'transport','酒店':'hotel','门票':'admission'}};
 const statuses={'待确认':'pending','已确认':'confirmed','已取消':'cancelled'};
 const records=[],free=[];
 for(const raw of source.split('\n')){
  const line=tidy(raw);if(!line)continue;
  if(!/^(?:预订|预定|票券)\s*[｜|]/.test(line)){free.push(raw);continue;}
  const fields=line.split(/[｜|]/).map(s=>s.trim());
  const [type,category,date,clock,title,state,endDate='']=fields;
  const table=kinds[type==='预定'?'预订':type];
  const time=clock==='待定'?'':clock;
  if(fields.length<6||fields.length>7||!Object.hasOwn(table,category)||!validDate(date)||!validTime(time)||!title||
   !Object.hasOwn(statuses,state)||endDate&&(!validDate(endDate)||endDate<date))
   fail('私人资料第 '+(records.length+1)+' 条格式不对。请按「预订或票券｜类型｜日期｜时间或待定｜名称｜状态」填写，末尾可加结束日期。');
  records.push({collection:type==='票券'?'tickets':'bookings',record:{id:randomUUID(),kind:table[category],title,date,time,endDate,status:statuses[state],visibility:'private',visibleTo:[]}});
 }
 return {records,free:free.join('\n')};
}

export function previewTemplate(source){
 if(typeof source!=='string'||source.length>80000)fail('请提交不超过 80000 字的文本。');
 const h=parseHandoff(source);
 if(!h)fail('首行需要【旅行交接稿 v1】，请复制模板后修改。');
 if(!/^【旅行交接稿\s+v1】$/i.test(tidy(source.trim().split('\n')[0])))fail('请只粘贴生成的行程文件，从【旅行交接稿 v1】开始，不要包含生成指令。');
 if(!source.split('\n').some(s=>tidy(s)==='【行程正文结束】'))fail('缺少【行程正文结束】，请检查内容是否完整。');
 if(h.privateSource)fail('私人资料请逐行使用票券或预订格式。其他笔记应放到【回顾与参考附录】。');
 const trip=emptyTrip(),warnings=[];
 applyHandoffStructure(trip,h);
 if(!h.meta['旅行名称'])trip.title=trip.cityTo+'旅行';
 if(!h.meta['出行人数'])warnings.push('没有填写出行人数，暂按 2 人显示。');
 for(const [i,day] of trip.days.entries()){
  if(!day.stops.length)warnings.push(day.date+' 暂无站点。');
  for(const [j,s] of day.stops.entries()){
   const node=h.days[i].nodes[j];
   if(s.shops?.length===40||s.extensions.length===30||s.preparations.length===30)
    warnings.push('「'+s.title+'」已达到单站容量，请核对是否有遗漏并按需拆分站点。');
   if(!s.location&&!s.mapLink)warnings.push(day.date+'「'+s.title+'」未填写导航点。');
   if(s.endTime&&s.endTime<s.time)warnings.push('「'+s.title+'」结束时间早于开始时间，请确认是否跨日。');
   if(node.lines.length>1&&!s.description&&!s.tips&&!s.transport&&!s.preparations.length&&!s.extensions.length&&!s.shops?.length&&!s.url&&!s.location&&!s.mapLink)
    fail('「'+s.title+'」下的说明未分类，请在文字前加「摘要：」或「提醒：」。');
  }
 }
 return {trip:validateTrip(trip),warnings:[...new Set(warnings)],excluded:[],local:true,segments:0};
}

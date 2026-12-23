import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAi} from '../lib/ai.mjs';
import {previewTemplate} from '../lib/handoff.mjs';
import {stopResourceRows,writeStopResourceRows} from '../public/reading.js';
import {validateTrip} from '../lib/model.mjs';
import {applyTaggedSections} from '../lib/tagged-sections.mjs';
import {emptyTrip} from '../lib/model.mjs';
import {example,snippet,localSource,inspectTrip} from '../public/import-guide.js';
import {mergeTrips} from '../public/merge.js';
import {activeStops,copyDayWithBranches} from '../public/branches.js';
import {planPartialUpdate} from '../public/partial-update.js';

test('actual downloadable template matches the displayed itinerary modules',()=>{
 const {trip,local}=previewTemplate(example);
 assert.ok(local);
 const [a,b]=trip.days;
 assert.equal(a.theme,'抵达与市区散步');
 assert.equal(a.stops.length,5);assert.equal(b.stops.length,3);
 assert.equal(a.stops[0].title,'旭川机场（取车）');
 assert.equal(a.stops[0].preparations.length,2);
 assert.equal(a.stops[1].extensions[0].title,'拍摄建议');
 const withPrice=previewTemplate(example.replace('提醒：提车前拍下车身和油表。','提醒：提车前拍下车身和油表。\n参考价：停车 500 日元\n营业时间：09:00–17:00'));
 assert.match(withPrice.trip.days[0].stops[0].tips,/参考价：停车 500 日元/);
 assert.match(withPrice.trip.days[0].stops[0].tips,/营业时间：09:00–17:00/);
 assert.equal(a.stops[3].layout,'area');assert.equal(a.stops[3].shops[1].tag,'补货');
 assert.equal(b.routeGroups[0].kind,'optional');
 assert.deepEqual(b.routeGroups[0].options[1].stopIds,[]);
 assert.equal(a.routeGroups[0].preparations.length,1);
 assert.deepEqual(a.routeGroups[0].preparations[0].decisionLinks,[{title:'天气预报（示例链接）',url:'https://example.com/weather'}]);
 const withNote=previewTemplate(example.replace('确认项参考：天气预报（示例链接）｜https://example.com/weather','确认提示：看不清实时画面就选室内方案。'));
 const check=withNote.trip.days[0].routeGroups[0].preparations[0];
 assert.equal(check.detail,'看不清实时画面就选室内方案。');
 assert.equal(check.decisionLinks,undefined);
 assert.match(b.stops[0].mapLink,/google/);assert.match(b.stops[0].url,/jrhokkaido/);
 assert.equal(trip.tickets[0].endDate,'2027-01-17');
 assert.equal(trip.bookings[0].visibility,'private');
 assert.equal(inspectTrip(trip).filter(x=>x.reason.includes('重叠')).length,0);
 a.stops[4].time='13:30';
 assert.equal(inspectTrip(trip).filter(x=>x.reason.includes('重叠')).length,1);
 assert.equal(previewTemplate(localSource(snippet,'2027-01-18','札幌')).trip.days[0].stops.length,2);
});

test('invalid structure is caught before writing, including ambiguous private rows',()=>{
 for(const [from,to] of [['09:00–10:00','09:65–10:00'],['2027-01-17｜札幌','2027-02-31｜札幌'],
 ['票券｜酒店','票券｜餐厅'],['【结束分支】',''],['旅行结束：2027-01-17','旅行结束：2027-01-14'],
 ['https://www.google.com','https://invalid.example']])assert.throws(()=>previewTemplate(example.replace(from,to)));
});

test('the structured private section and appendix never go to MiMo, even if a model skips every node',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'trip-ai-import-'));t.after(()=>rm(dir,{force:true,recursive:true}));
 const bodies=[];
 const ai=createAi(dir,{fetchImpl:async(_,o)=>{
  bodies.push(JSON.parse(o.body).messages[1].content);
  return Response.json({choices:[{message:{content:JSON.stringify({trip:{title:'北海道',days:[]}})}}]});
 }});
 await ai.saveSettings({apiKey:'test-only-key-not-a-real-account'});
 const {trip}=await ai.organize(example);
 assert.ok(bodies.length);assert.doesNotMatch(bodies.join(''),/札幌午餐示例|旭川住宿示例|本文件仅演示/);
 assert.equal(trip.tickets.length,1);assert.equal(trip.bookings.length,1);
 assert.equal(trip.days[0].routeGroups.length,1);
 assert.equal(trip.days[0].stops[3].shops.length,3);
});

test('cross-year source dates and simultaneous stops survive rule-based recovery',()=>{
 const trip=emptyTrip();
 applyTaggedSections(trip,'2026年12月31日｜东京\n09:00–9:30｜站点甲\n摘要：甲\n09:00｜站点乙\n摘要：乙\n2027年1月1日｜札幌\n10:00｜站点丙');
 assert.deepEqual(trip.days.map(d=>d.date),['2026-12-31','2027-01-01']);
 assert.equal(trip.days[0].stops[0].endTime,'09:30');
 assert.deepEqual(trip.days[0].stops.map(s=>s.description),['甲','乙']);
});

test('replacing only orders preserves timeline, owner, sharing, and bookings outside the time window',()=>{
 const current=previewTemplate(example).trip,incoming=emptyTrip();
 const record=current.bookings[0],date=record.date;
 Object.assign(record,{visibility:'selected',visibleTo:['wife'],ownerId:'me',used:true});
 incoming.bookings=[{...record,id:'new',time:'12:35',used:false,ownerId:'',visibility:'private',visibleTo:[],notes:'NEW'}];
 const options={userId:'me',date,mode:'replace',start:'12:00',end:'13:00'};
 const result=planPartialUpdate(current,incoming,options);
 assert.deepEqual(result.trip.days,current.days);
 assert.deepEqual(result.trip.bookings[0],{...record,notes:'NEW',time:'12:35'});
 record.time='08:00';
 assert.equal(planPartialUpdate(current,incoming,options).trip.bookings.length,2);
 record.time='12:35';record.ownerId='other';
 assert.equal(planPartialUpdate(current,incoming,options).trip.bookings.length,2);
 assert.equal(mergeTrips(current,incoming,'me').bookings.length,2);
});

test('merging a partial branch keeps unmentioned alternatives off the shared timeline',()=>{
 const current=previewTemplate(example).trip,day=current.days[0],group=day.routeGroups[0];
 group.selectedOptionId=group.options[1].id;group.preparations[0].done=true;
 const part=structuredClone(current);
 part.days[0].routeGroups[0].options.pop();part.days[0].stops.splice(2,1);
 const merged=mergeTrips(current,part).days[0];
 assert.equal(merged.routeGroups[0].options.length,2);
 assert.equal(merged.routeGroups[0].selectedOptionId,group.selectedOptionId);
 assert.equal(activeStops(merged).length,4);
 let seq=0;day.stops[0].preparations[0].done=true;
 const copy=copyDayWithBranches(day,()=>String(++seq));
 assert.equal(copy.routeGroups[0].preparations[0].done,false);assert.equal(copy.stops[0].preparations[0].done,false);
});


test('reject a pasted prompt, truncated source or mismatched day instead of creating the wrong trip',()=>{
 assert.throws(()=>previewTemplate('请按下文生成示例\n'+example),/生成指令/);
 assert.throws(()=>previewTemplate(example.replace('【行程正文结束】','')),/行程正文结束/);
 assert.throws(()=>localSource('1月19日｜小樽\n10:00｜散步','2027-01-18','札幌'),/日期与所选日期不一致/);
 const trip=previewTemplate(example).trip;
 trip.days.push(structuredClone(trip.days[0]));
 assert.throws(()=>planPartialUpdate(trip,emptyTrip(),{date:'2027-01-16'}),/多个相同日期/);
});

test('template retains primary and secondary maps and keeps subgroup navigation inside its extension',()=>{
 const source=example
  .replace('摘要：领取行李，办理租车手续。',`地图链接：https://www.google.com/maps/search/?api=1&query=rental
地图链接：https://www.google.com/maps/search/?api=1&query=terminal
摘要：领取行李，办理租车手续。`)
  .replace('常磐公园（散步）','常磐公园（步行摄影）')
  .replace('沿湖寻找能拍到树影的角度。',`导航点：公园南门
地图链接：https://www.google.com/maps/search/?api=1&query=south-gate
沿湖寻找能拍到树影的角度。
准备事项：
- [ ] 带相机`);
 const [pickup,park]=previewTemplate(source).trip.days[0].stops;
 assert.match(pickup.mapLink,/query=rental$/);
 assert.match(pickup.extensions.find(e=>e.title==='更多地图导航').body,/query=terminal$/);
 assert.equal(park.title,'常磐公园（步行摄影）');
 assert.equal(park.mapLink,'');
 assert.equal(park.location,'常磐公園 旭川');
 assert.match(park.extensions[0].body,/query=south-gate/);
 assert.match(park.extensions[0].body,/沿湖寻找/);
 assert.equal(park.preparations[0].title,'带相机');
});

test('editing resource rows keeps their names and leaves other modules alone',()=>{
 const {trip}=previewTemplate(example);
 const stop=trip.days[0].stops[0];
 stop.mapLink='https://www.google.com/maps/search/?api=1&query=terminal';
 stop.url='https://example.com/first';
 stop.extensions.push({id:'extra-fixture-link',title:'更多参考链接',body:'https://example.com/second'});
 const rows=stopResourceRows(stop,'reference');
 assert.equal(rows.length,2);
 rows[1].title='备用资料';
 writeStopResourceRows(stop,'reference',rows,()=>{throw Error('Preserve existing link block');});
 const saved=validateTrip(trip).days[0].stops[0];
 assert.equal(saved.mapLink,stop.mapLink);
 assert.deepEqual(stopResourceRows(saved,'reference'),rows);
 writeStopResourceRows(saved,'reference',[rows[1]],()=>{throw Error('No extra links left');});
 assert.equal(saved.url,'https://example.com/second');
 assert.equal(saved.extensions.some(e=>e.title==='更多参考链接'),false);
 assert.equal(stopResourceRows(saved,'reference')[0].title,'备用资料');
});

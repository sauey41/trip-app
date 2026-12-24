import test from 'node:test';
import assert from 'node:assert/strict';
import {stopTimeText} from '../public/schedule.js';
import {legInfo, travelMode, durationFrom, estimatedPairs, illustration} from '../public/journey.js';

test('travel durations distinguish a flight, a partial walk and a scheduled visit',()=>{
 const previous={location:'上海浦东机场'};
 const flight={kind:'flight',title:'上海 → 东京',time:'13:35',endTime:'17:25',transport:'全日空 NH920；飞行2小时50分。'};
 assert.equal(legInfo(previous,flight).duration,'约 2小时50分钟');
 assert.equal(legInfo(previous,{...flight,transport:''}).duration,'用时待定');
 assert.equal(durationFrom('自驾，正常参考3.5–4小时。'),'3.5–4小时');
 assert.equal(durationFrom('京急线到机场，出口步行约3分钟。'),'');
 assert.equal(durationFrom('乘车20分钟，步行8分钟。'),'');
 assert.equal(durationFrom('步行预计约5–8分钟。'),'5–8分钟');
 assert.equal(legInfo(previous,{title:'午餐',time:'11:00',endTime:'13:00',transport:'步行'}).duration,'用时待定');
});

test('directions and estimates follow the active endpoints after a reorder',()=>{
 const from={location:'旅馆 & 车站'},to={location:'博物馆',id:'stop',transport:'步行'};
 const stops=[from,to];
 assert.equal(estimatedPairs(stops).length,1);
 const url=new URL(legInfo(...stops).url);
 assert.equal(url.searchParams.get('origin'),from.location);
 assert.equal(url.searchParams.get('destination'),to.location);
 assert.equal(url.searchParams.get('travelmode'),'walking');
 to.travelEstimate={...estimatedPairs(stops)[0],minutes:12,mode:'步行'};
 assert.equal(legInfo(from,to).duration,'AI 估算 12 分钟');
 assert.equal(legInfo({location:'公园'},to).duration,'用时待定');
 assert.equal(legInfo(from,{...to,transport:'巴士约 5 分钟'}).duration,'约 5分钟');
 assert.equal(legInfo(from,from).mode,'同一地点');
 assert.equal(illustration({title:'上海浦东机场'}),'pvg');
 assert.equal(illustration({title:'上海浦东机场 T2'}),'pvgTerminal');
 assert.equal(illustration({title:'青池',location:'白金青い池'}),'blue');
});

test('transport to a ropeway is distinct from boarding it',()=>{
 const rental={location:'东神乐租车行'};
 const base={location:'旭岳缆车山麓站',transport:'自驾约 50–65 分钟到山麓站，停好车后乘往返缆车。'};
 const leg=legInfo(rental,base);
 assert.equal(leg.mode,'自驾');
 assert.equal(leg.duration,'约 50–65分钟');
 const url=new URL(leg.url);
 assert.equal(url.searchParams.get('origin'),rental.location);
 assert.equal(url.searchParams.get('destination'),base.location);
 assert.equal(url.searchParams.get('travelmode'),'driving');
 assert.equal(travelMode('从缆车下站步行返回停车场。'),'步行');
 assert.equal(legInfo(base,{location:'姿见站',transport:'乘旭岳缆车上行，单程约10分钟。'}).url,'');
 assert.equal(legInfo(base,{location:'姿见站',transport:'站旁步行观景。',noAutoNavigation:true}).url,'');
});

test('actual times adjust plan ranges without moving a fixed appointment',()=>{
 const lunch={timing:{label:'午餐参考',anchor:'morning',offsets:[45,60,75,90],variant:{optionId:'early',label:'可提前午餐',offsets:[15,25,45,55]}}};
 const morning={routeGroups:[{selectedOptionId:'early'}]};
 assert.equal(stopTimeText(lunch,morning,{}),'可提前午餐');
 assert.equal(stopTimeText(lunch,morning,{morning:'12:00'}),'预计 12:15–12:25 到 · 12:45–12:55 结束');
 assert.equal(stopTimeText({timing:{label:'看景',anchor:'lunch',offsets:[20,25,40,45],deadline:'16:00'}},morning,{lunch:'15:45'}),'时间不足 · 建议跳过本站');
 assert.equal(stopTimeText({time:'18:00'},morning,{lunch:'16:00'}),'18:00');
});

test('round trips depart from their return point and an optional walk needs its full window',()=>{
 const outing={location:'河桥',departureLocation:'观光中心停车场'};
 const next={location:'旭川市区',transport:'自驾约 55–75 分钟。'};
 assert.equal(new URL(legInfo(outing,next).url).searchParams.get('origin'),outing.departureLocation);
 const walk={timing:{label:'蓝河短线',anchor:'treeEnd',offsets:[45,65,65,95],deadline:'16:00',requireWindow:true}};
 assert.match(stopTimeText(walk,null,{treeEnd:'14:55'}),/跳过/);
 assert.match(stopTimeText(walk,null,{treeEnd:'14:30'}),/15:15–15:35/);
});

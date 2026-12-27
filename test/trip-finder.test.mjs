import test from 'node:test';
import assert from 'node:assert/strict';
import {searchRows,filterRows} from '../public/trip-finder.js';
import {pendingPreparationCount} from '../public/preparations.js';
import {writeStopResourceRows} from '../public/reading.js';

function fixture(){
 const group={id:'route',title:'上午路线',selectedOptionId:'a',preparations:[{id:'weather',title:'确认天气'}],
  options:[{id:'a',title:'Plan A',stopIds:['peak']},{id:'b',title:'Plan B',stopIds:['park']}]};
 const stops=[
  {id:'peak',title:'旭岳',time:'09:30',preparations:[{id:'gear',title:'租装备'},{id:'pass',title:'车票',done:true}]},
  {id:'park',title:'公园',time:'09:00',shops:[{name:'Kiitos'}],preparations:[{id:'ski',title:'雪具'}]}
 ];
 return {days:[{date:'2027-01-16',city:'旭川',routeGroups:[group],stops}],
  bookings:[{id:'food',title:'午餐',date:'2027-01-16',reference:'BK-12345',used:true}],
  tickets:[{id:'flight',title:'航班',date:'2027-01-15'}]};
}

test('search by date, time, shop and reference across visible records without changing route',()=>{
 const trip=fixture(),prior=structuredClone(trip);
 const rows=searchRows(trip);
 assert.equal(filterRows(rows,'all','')[0].id,'flight');
 for(const date of ['1/16','01/16','１月１６日','2027-01-16']){
  assert.deepEqual(filterRows(rows,'days',date+' 09：00 KIITOS').map(r=>r.id),['park']);
 }
 assert.equal(filterRows(rows,'bookings','bk-12345')[0].id,'food');
 assert.equal(filterRows(rows,'tickets','bk-12345').length,0);
 assert.deepEqual(trip,prior);
 trip.bookings=[];
 assert.equal(filterRows(searchRows(trip),'all','bk-12345').length,0);
});

test('pending list follows the selected branch and matches the count',()=>{
 const trip=fixture(),group=trip.days[0].routeGroups[0];
 for(const [choice,expected] of [['a',['gear','weather']],['b',['ski','weather']],['',['weather']]]){
  group.selectedOptionId=choice;
  const pending=filterRows(searchRows(trip),'pending','');
  assert.equal(pending.length,pendingPreparationCount(trip));
  assert.deepEqual(pending.map(row=>row.prep).sort(),expected);
 }
 group.preparations[0].done=true;
 assert.deepEqual(filterRows(searchRows(trip),'pending',''),[]);
});

test('resource validation points to the exact row without partially rewriting a stop',()=>{
 const stop={url:'https://example.org/'};
 const row={title:'官网',url:'https://example.org/other'};
 for(const [invalid,field] of [[row,'url'],[{...row,url:''},'url'],[{title:'x'.repeat(181),url:stop.url},'title']]){
  assert.throws(()=>writeStopResourceRows(stop,'reference',[row,invalid],()=>''),{rowIndex:1,field});
  assert.deepEqual(stop,{url:'https://example.org/'});
 }
});

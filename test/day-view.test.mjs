import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeather,forecastFor} from '../lib/weather.mjs';
import {routePoints,weatherCity} from '../public/route-points.js';
import {diagram} from '../public/day-view.js';

test('an active branch changes route direction and inactive places stay out',()=>{
 const day={city:'札幌 → 小樽 → 札幌',stops:[
  {id:'a',title:'札幌'},{id:'b',title:'小樽'},{id:'c',title:'旭川'},{id:'d',title:'返回札幌'}
 ],routeGroups:[{selectedOptionId:'west',options:[{id:'west',stopIds:['b']},{id:'east',stopIds:['c']}]}]};
 const route=routePoints(day);
 assert.deepEqual(route.map(p=>p.name),['札幌','小樽','札幌']);
 assert.ok(route[0].lon>route[1].lon);
 const svg=diagram(route);
 assert.doesNotMatch(svg,/NaN|Infinity|旭川/);
 day.routeGroups[0].selectedOptionId='east';
 assert.deepEqual(routePoints(day).map(p=>p.name),['札幌','旭川','札幌']);
 assert.equal(weatherCity(day).name,'札幌');
});
test('coordinate-free days are schematic, labels escaped and empty days hidden',()=>{
 const points=routePoints({city:'海边',stops:[{title:'<甲>'},{title:'乙'}]});
 assert.equal(points[0].lat,undefined);
 assert.match(diagram(points),/&lt;甲&gt;/);
 assert.equal(diagram([]),'');
 assert.doesNotMatch(diagram([{name:'站',lat:0,lon:0}]),/NaN|Infinity/);
});
const data={current:{time:'2027-01-13T16:15',temperature_2m:2.4,weather_code:0},
 daily:{time:['2027-01-15'],weather_code:[71],temperature_2m_max:[-1.6],temperature_2m_min:[-8.8]}};
test('weather is city-cached but selected by the exact local date, never substitutes current for forecast',async()=>{
 let calls=0;
 const query=createWeather({fetchImpl:async url=>{
  calls++;
  assert.equal(new URL(url).hostname,'api.open-meteo.com');
  assert.ok(!url.includes('private'));
  return Response.json(data);
 }});
 const day={city:'上海 → 东京',date:'2027-01-15',stops:[{title:'private'}]};
 const [a,b]=await Promise.all([query(day),query({...day,date:'2027-02-01'})]);
 assert.equal(calls,1);
 assert.deepEqual(a,{city:'东京',kind:'forecast',date:day.date,low:-9,high:-2,code:71});
 assert.equal(b.kind,'current');
 assert.equal(forecastFor({daily:{time:['2027-01-15']}},day.date).kind,'unavailable');
 assert.equal((await query({city:'待定'})).kind,'unknown');
 assert.equal((await createWeather({fetchImpl:async()=>{throw Error();}})(day)).kind,'unavailable');
});

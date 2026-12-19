import assert from 'node:assert/strict';
import test from 'node:test';
import {nearby,meters,createLocator} from '../public/live-map.js';
import {stationPoint,routePoints} from '../public/route-points.js';

test('map pin sources are shared by both maps, with no distance to a guessed city or viewport',()=>{
 const pin={title:'公园',mapLink:'https://www.google.com/maps/search/?api=1&query=43.765%2C142.359'};
 const graphic=routePoints({stops:[pin]});
 assert.equal(graphic[0].precision,'pin');
 assert.equal(graphic[0].lat,43.765);
 assert.equal(stationPoint({title:'酒店',mapLink:'https://www.google.com/maps/@43,141,14z'}),null);
 assert.equal(stationPoint({title:'公园',location:'91,120'}),null);
 assert.equal(stationPoint({title:'车站',location:'43.764,142.360｜东口'}).precision,'pin');
 const center=stationPoint({title:'旭川商店街'});
 const landmark=stationPoint({title:'酒店',location:'Hotel Mates Asahikawa'});
 assert.equal(center.precision,'area');assert.equal(landmark.precision,'landmark');
 const list=[center,landmark,graphic[0]];
 assert.deepEqual(nearby({...graphic[0],accuracy:12},list).map(p=>p.precision),['pin','landmark']);
 assert.deepEqual(nearby({...landmark,accuracy:2000},list),[]);
 assert.ok(meters({lat:0,lon:179.999},{lat:0,lon:-179.999})<225);
});

test('GPS watcher releases id zero, ignores old fixes and handles a temporary loss of signal',()=>{
 const calls=[],clears=[],updates=[],failures=[];
 let waiting=0;
 const geo={watchPosition(ok,error,options){return calls.push({ok,error,options})-1;},clearWatch(id){clears.push(id);}};
 const watcher=createLocator(geo,{update:p=>updates.push(p),fail:c=>failures.push(c),waiting:()=>waiting++});
 const sample={coords:{latitude:43.765,longitude:142.359,accuracy:15},timestamp:100};
 assert.equal(calls.length,0);
 watcher.start();
 assert.equal(calls[0].options.enableHighAccuracy,true);
 calls[0].ok(sample);calls[0].error({code:2});calls[0].ok(sample);
 assert.equal(waiting,1);assert.equal(updates.length,2);
 watcher.start();calls[0].ok(sample);calls[0].error({code:1});
 assert.equal(updates.length,2);assert.deepEqual(failures,[]);
 calls[1].error({code:1});calls[1].ok(sample);
 watcher.stop();
 assert.deepEqual(clears,[0,1]);assert.equal(updates.length,2);assert.deepEqual(failures,[1]);
});

test('a browser policy exception leaves no active position watch',()=>{
 let code;
 const watcher=createLocator({watchPosition(){throw Error('denied');}},{fail:c=>{code=c;}});
 watcher.start();watcher.stop();assert.equal(code,1);
});

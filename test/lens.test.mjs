import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {photoStrip,recommendations} from '../public/lens.js';
import {routePoints} from '../public/route-points.js';

test('station suggestions match only the station or the nearby hotel, independently of uploads',async()=>{
 const hotel={title:'Hotel Mates Asahikawa（入住停车）',location:'ホテルメイツ旭川｜旭川市'};
 const {items,label}=recommendations(hotel);
 assert.equal(items.length,4);
 assert.equal(label,'周边 · 旭川站');
 assert.equal(recommendations({title:'JR 旭川駅'}).label,'旭川站');
 for(const title of ['旭川机场','旭川动物园','旭川駅前商场','返回旭川酒店']){
  assert.deepEqual(recommendations({title}).items,[]);
 }
 assert.deepEqual(recommendations({...hotel,title:'返回旭川酒店'}).items,[]);
 const credits=await readFile(new URL('../public/credits.html',import.meta.url),'utf8');
 for(const item of items){
  assert.ok(credits.includes('id="'+item.credit.split('#')[1]+'"'));
  const bytes=await readFile(new URL('../public'+item.src,import.meta.url));
  assert.equal(bytes.readUInt16BE(0),0xffd8);
 }
 assert.doesNotMatch(photoStrip(hotel,false).gallery,/data-lens-add/);
 assert.match(photoStrip(hotel,true).gallery,/data-lens-add/);
});

test('an uploaded reference stays on its stop, with a drawer even when no examples match',()=>{
 const place={id:'a',title:'A',photos:[{id:'abc.jpg',caption:'<img>'}]};
 const {gallery}=photoStrip(place,false);
 assert.match(gallery,/\/api\/photos\/abc.jpg/);
 assert.match(gallery,/&lt;img&gt;/);
 assert.doesNotMatch(gallery,/data-lens-input/);
 const {action}=photoStrip({id:'b',title:'A'},true);
 assert.match(action,/data-lens-toggle/);
 assert.match(action,/data-lens-input/);
 assert.doesNotMatch(action,/abc.jpg/);
 assert.match(action,/添加参考图片/);
 assert.deepEqual(photoStrip({id:'b',title:'A'},false),{});
 assert.deepEqual(photoStrip({...place,hiddenResources:['photos']},true),{});
 assert.match(photoStrip({...place,hiddenResources:['reference']},true).gallery,/data-lens-toggle/);
});

test('one four-tile preview budget covers both uploads and nearby suggestions',()=>{
 for(const [uploads,nearby] of [[1,0],[4,0],[5,0],[8,0],[0,4],[2,4],[4,4],[20,4]]){
  const photos=Array.from({length:uploads},(_,i)=>({id:i+'.jpg'}));
  const stop={id:'test',title:nearby?'旭川站':'A',photos};
  const count=uploads+nearby;
  const {gallery}=photoStrip(stop,true);
  assert.equal(gallery.match(/data-lens-picture=/g)?.length,Math.min(count,4));
  assert.ok(gallery.includes('<small>'+count+' 张</small>'));
  if(count>4)assert.ok(gallery.includes('>+'+(count-4)+'</span>'));
  else assert.doesNotMatch(gallery,/lens-more/);
  if(uploads>4)assert.doesNotMatch(gallery,/photos\/4\.jpg/);
  if(uploads>=4)assert.doesNotMatch(gallery,/lenssnow\.jpg/);
  assert.equal(stop.photos.length,uploads);
 }
});

test('highlight the first upcoming stop even if two points merge, skip missed and completed stops',()=>{
 const day={stops:[{title:'札幌',status:'done'},{title:'小樽',progress:'incomplete'},{title:'小樽'},{title:'旭川'}]};
 assert.deepEqual(routePoints(day).filter(p=>p.next).map(p=>p.name),['小樽']);
 day.stops.forEach(s=>s.progress='completed');
 assert.equal(routePoints(day).some(p=>p.next),false);
});

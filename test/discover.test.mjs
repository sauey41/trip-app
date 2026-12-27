import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {createStore} from '../lib/store.mjs';
import {emptyTrip} from '../lib/model.mjs';
import {buildGuide,candidates} from '../lib/guide-filter.mjs';
import {stripMetadata} from '../lib/guide-media.mjs';

const owner={id:randomUUID()},peer={id:randomUUID()};
const sample=()=>({...emptyTrip(),title:'仅内部可见',cityTo:'北海道',notice:'private',
 bookings:[{id:'order',title:'私人预订',kind:'food',status:'confirmed',reference:'ABC123456'}],
 tickets:[{id:'paper',title:'票据',kind:'hotel',status:'confirmed'}],
 days:[{id:'day',city:'小樽',date:'2027-01-16',stops:['出发地早餐','NH 4781','机场取车','小樽运河','寿司屋通','私人酒店','订单 102030','海边咖啡'].map((title,i)=>({
  id:'s'+i,title,kind:['food','flight','transport','walk','food','hotel','walk','food'][i],status:'confirmed',
  time:'12:00',description:'private',url:'https://travel.example.org/info?token=private#private',tips:'私人提醒',progress:'completed'
 }))}]});
const fake={settings:async()=>({configured:true}),chat:async messages=>{
 const {items:rows}=JSON.parse(messages[1].content);
 assert.doesNotMatch(messages[1].content,/出发地早餐|private|私人|票据|NH 4781|2027|ABC123456|102030|https/);
 return {keep:rows.reverse().map(row=>({n:row.n,name:row.label==='海边咖啡'?'模型虚构':row.label,type:row.meal||'景点',url:'private'}))};
}};
async function database(t){
 const dir=await mkdtemp(join(tmpdir(),'guide-test-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 const store=createStore(dir);
 const entry=await store.create(sample(),owner.id);
 await store.setShare(entry.id,peer.id,'edit');
 return {store,entry,dir,g:store.guides};
}
async function draft(g,id){
 const {job}=await g.start(id,owner,fake);
 for(let i=0;i<50;i++){
  const response=await g.poll(id,owner,job);
  if(response.draft)return {job,confirm:true,style:'自由行',keep:response.draft.days[0].stops.map(s=>({key:s.key}))};
  await new Promise(r=>setTimeout(r,5));
 }
 throw Error('timeout');
}

test('public selection starts after arrival, keeps source order, strips free text and rejects invented labels',async()=>{
 const trip=sample();
 const result=await buildGuide(trip,fake);
 assert.deepEqual(result.days[0].stops.map(s=>[s.name,s.type]),[['小樽运河','景点'],['寿司屋通','午餐']]);
 assert.equal(result.days[0].stops[0].url,'https://travel.example.org/info');
 trip.days[0].routeGroups=[{options:[{id:'a',stopIds:['s3']},{id:'b',stopIds:['s4']}]}];
 assert.ok(!candidates(trip).some(r=>r.input.label==='寿司屋通'));
 trip.days[0].routeGroups[0].selectedOptionId='b';
 assert.ok(!candidates(trip).some(r=>r.input.label==='小樽运河'));
 await assert.rejects(buildGuide(trip,{chat:async()=>({keep:[]})}),/未识别/);
});

test('only authors approve a server-generated draft, copies are independent and revocation invalidates the public URL',async t=>{
 const {g,entry,store}=await database(t);
 const {id}=entry;
 const old=await store.manageTemplate(id,owner.id,false,'publish',entry.revision);
 assert.ok(!(await g.list()).some(item=>item.id===old.published.id));
 await assert.rejects(g.start(id,peer,fake),{status:403});
 const data=await draft(g,id);
 await assert.rejects(g.publish(id,peer,data));
 await assert.rejects(g.publish(id,owner,{...data,confirm:false}));
 assert.ok((await g.list()).every(s=>s.sample));
 const guide=await g.publish(id,owner,{...data,days:sample().days,secret:'private'});
 const snapshot=await g.read(guide.id);
 assert.doesNotMatch(JSON.stringify(snapshot),/private|2027|NH 4781|ABC123456|私人|example.org|owner|tripId|userId|订单|票据/);
 assert.equal(snapshot.days[0].stops.length,2);
 await assert.rejects(g.use(guide.id,{},''),{status:403});
 const copy=await g.use(guide.id,peer,'2028-03-01');
 const {trip}=await store.read(copy.id);
 assert.equal(trip.startDate,'2028-03-01');
 assert.deepEqual(trip.bookings,[]);
 assert.equal(trip.days[0].stops[0].progress,'upcoming');
 assert.notEqual(trip.days[0].stops[0].id,'s3');
 assert.equal((await g.read(guide.id)).copies,1);
 await assert.rejects(g.remove(id,peer),{status:403});
 await g.remove(id,owner);
 await assert.rejects(g.read(guide.id),{status:404});
 assert.deepEqual((await store.read(copy.id)).trip,trip);
 assert.equal((await store.read(id)).trip.days[0].stops.length,8);
});

test('draft becomes invalid after a concurrent change',async t=>{
 const {g,entry,store}=await database(t);
 const data=await draft(g,entry.id);
 await store.setProgress(entry.id,'s3','incomplete');
 await assert.rejects(g.publish(entry.id,owner,data),{status:409});
 assert.ok((await g.list()).every(s=>s.sample));
});

test('photos require uploader ownership, opt-in and a cleaned derivative; originals never become public',async t=>{
 const {dir,entry,g,store}=await database(t);
 const path=join(dir,'attachments');
 await mkdir(path,{recursive:true});
 const image=await readFile(new URL('../public/assets/places/otaru.jpg',import.meta.url));
 const tagged=Buffer.concat([image.subarray(0,2),Buffer.from([255,225,0,9]),Buffer.from('private'),image.subarray(2)]);
 assert.ok(!stripMetadata(tagged).includes('private'));
 const stop=entry.trip.days[0].stops[3];
 for(const actor of [peer,owner]){
  const key=randomUUID()+'.jpg';
  await writeFile(join(path,key),tagged);
  await writeFile(join(path,key+'.access.json'),JSON.stringify({tripId:entry.id,userId:actor.id}));
  stop.photos.push({id:key,name:'private.jpg',caption:'private'});
 }
 await store.save(entry.trip,entry.revision,entry.id,owner.id);
 const data=await draft(g,entry.id);
 const preview=await g.poll(entry.id,owner,data.job);
 assert.deepEqual(preview.draft.days[0].stops[0].photos,[stop.photos[1].id]);
 data.keep[0].photos=[0,1];
 const guide=await g.publish(entry.id,owner,data);
 const snapshot=await g.read(guide.id);
 assert.equal(snapshot.days[0].stops[0].photos.length,1);
 const token=snapshot.days[0].stops[0].photos[0].split('/').at(-1);
 assert.ok(!(await g.image(guide.id,token)).bytes.includes('private'));
 await g.remove(entry.id,owner);
 await assert.rejects(g.image(guide.id,token),{status:404});
});

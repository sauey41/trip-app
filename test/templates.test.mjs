import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createStore} from '../lib/store.mjs';
import {emptyTrip} from '../lib/model.mjs';

test('published templates carry routes without private assets and count distinct adopters',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'trip-template-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const store=createStore(directory),owner=randomUUID(),member=randomUUID();
 const input={...emptyTrip(),startDate:'2027-01-15',endDate:'2027-01-17',
  tickets:[{id:'ticket',title:'私人订单',kind:'hotel',status:'confirmed'}],
  days:[{id:'day',date:'2027-01-15',city:'札幌',stops:[
   {id:'one',title:'第一站',kind:'walk',status:'confirmed',progress:'completed',
    url:'https://example.com/private',photos:[{id:randomUUID()+'.png',name:'私人图片'}],
    preparations:[{id:'task',title:'看营业时间',done:true}]},
  ],routeGroups:[{id:'routes',title:'天气方案',selectedOptionId:'a',options:[
   {id:'a',title:'方案 A',stopIds:['one']},{id:'b',title:'跳过',stopIds:[]}
  ]}]},{id:'late',date:'2027-01-17',city:'小樽',stops:[]}]};
 const original=await store.create(input,owner);
 await assert.rejects(store.manageTemplate(original.id,member,false,'publish',0),{status:404});
 await assert.rejects(store.manageTemplate(original.id,owner,false,'publish',-1),{status:409});
 const {published}=await store.manageTemplate(original.id,owner,false,'publish',0);
 const preview=await store.readTemplate(published.id);
 assert.equal(preview.days[0].date,'');
 assert.equal(preview.days[0].stops[0].progress,'upcoming');
 assert.deepEqual(preview.days[0].stops[0].photos,[]);
 assert.equal(preview.days[0].stops[0].url,'');
 assert.equal(preview.days[0].stops[0].preparations[0].done,false);
 assert.equal(preview.days[0].routeGroups[0].selectedOptionId,'');
 assert.equal(preview.days[0].routeGroups[0].options[0].stopIds[0],preview.days[0].stops[0].id);
 assert.ok(!JSON.stringify(preview).includes('私人订单'));
 assert.ok(!JSON.stringify(preview).includes(owner));
 const first=await store.useTemplate(published.id,member,'2027-04-10');
 await store.useTemplate(published.id,member,'');
 await store.useTemplate(published.id,owner,'');
 assert.equal((await store.readTemplate(published.id)).copies,1);
 const copy=await store.read(first.id);
 assert.equal(copy.ownerId,member);
 assert.equal(copy.trip.days[1].date,'2027-04-12');
 assert.equal(copy.trip.tickets.length,0);
 assert.notEqual(copy.trip.days[0].stops[0].id,preview.days[0].stops[0].id);
 copy.trip.days[0].stops[0].title='我调整了这里';
 await store.save(copy.trip,copy.revision,copy.id,member);
 assert.equal((await store.read(original.id)).trip.days[0].stops[0].title,'第一站');
 await store.manageTemplate(original.id,owner,false,'revoke');
 await assert.rejects(store.readTemplate(published.id),{status:404});
 assert.equal((await store.read(copy.id)).trip.days[0].stops[0].title,'我调整了这里');
 const republished=(await createStore(directory).manageTemplate(original.id,owner,false,'publish',0)).published;
 assert.notEqual(republished.id,published.id);
 assert.equal(republished.copies,1);
 await assert.rejects(store.useTemplate(published.id,member,''),{status:404});
 await store.remove(original.id);
 await assert.rejects(store.readTemplate(republished.id),{status:404});
});

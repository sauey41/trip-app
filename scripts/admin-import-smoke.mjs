import {createApp} from '../server.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const dir=await mkdtemp(join(tmpdir(),'admin-import-'));
let mimoCalls=0;
const server=createApp({dataDir:dir,secureCookie:false,fetchImpl:async url=>{
 if(String(url).includes('xiaomimimo.com'))mimoCalls++;
 return new Response('unavailable',{status:503});
}}).listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
const owner=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const reader=await browser.newContext({viewport:{width:320,height:700},hasTouch:true,isMobile:true});
const password='temporary-fixture-password',errors=[];
const req=async(c,path,method='GET',data,headers)=>{
 const r=await c.request.fetch(base+path,{method,data,headers});
 assert.ok(r.ok(),path+' '+r.status());return r.json();
};
try{
 await req(owner,'/api/setup','POST',{password,confirmPassword:password});
 await req(owner,'/api/owner/claim','POST',{username:'owner',password,confirmPassword:password});
 const auth=await req(owner,'/api/login','POST',{username:'owner',password});
 const headers={'X-CSRF-Token':auth.csrf};
 const member=await req(reader,'/api/register','POST',{username:'editor',password,confirmPassword:password});
 await req(owner,'/api/users/'+member.user.id,'PATCH',{action:'approve'},headers);
 await req(reader,'/api/login','POST',{username:'editor',password});
 const {example,snippet}=await import('../public/import-guide.js');
 const page=await owner.newPage();
 page.setDefaultTimeout(4000);
 const watch=p=>p.on('pageerror',e=>{console.log('error',e.stack.slice(0,210));errors.push(e.message)});
 watch(page);
 const start=(await req(owner,'/api/trips')).trips[0];

 const click=async s=>page.locator(s).first().click();
 const tab=key=>click('[data-section="'+key+'"]');
 await page.goto(base+'/admin?trip='+start.id);await tab('ai');


 const download=page.waitForEvent('download');await click('[data-guide=download]');
 assert.equal(await (await download).suggestedFilename(),'贝克旅行-行程模板.txt');
 await page.locator('#ai-source').fill(example);
 await click('[data-action=template]');await page.locator('#ai-preview').waitFor();
 assert.match(await page.locator('#ai-preview').innerText(),/2 个分支/);
 await click('[data-action=ai-new-trip]');
 await page.locator('.trip-checks').waitFor();const id=await page.locator('#trip-selector').inputValue();
 assert.notEqual(id,start.id);
 await click('.trip-checks summary');await click('[data-check-day]');
 await page.locator('details.item[open]').first().waitFor();
 await tab('partial');await page.locator('#partial-date').fill('2027-01-18');
 await page.locator('#partial-source').fill(snippet);await click('[data-action=partial-template]');
 await page.locator('#partial-preview').waitFor();
 await click('[data-action=partial-apply]');
 await page.locator('#partial-preview').waitFor({state:'detached'});
 let current=await req(owner,'/api/trips/'+id);
 assert.equal(current.trip.days.length,3);assert.equal(current.trip.tickets.length,1);
 assert.equal(current.trip.tickets[0].ownerId,(await req(owner,'/api/session')).userId);
 assert.equal(current.trip.tickets[0].visibility,'private');
 await tab('memories');const draft=page.locator('[data-memory]').first();
 await draft.fill('草稿不丢失');await tab('overview');await tab('memories');assert.equal(await draft.inputValue(),'草稿不丢失');
 await tab('ai');await page.locator('#ai-source').fill(example);await click('[data-action=template]');await page.locator('#ai-preview').waitFor();
 await page.selectOption('#trip-selector',start.id);await click('#confirm-action');await page.locator('[data-path="title"]').waitFor();
 await tab('ai');assert.equal(await page.locator('#ai-source').inputValue(),'');assert.equal(await page.locator('#ai-preview').count(),0);
 await req(owner,'/api/trips/'+id+'/shares/'+member.user.id,'PUT',{permission:'edit'},headers);
 const other=await reader.newPage();watch(other);other.setDefaultTimeout(4400);await other.goto(base+'/admin?trip='+id);
 await other.locator('[data-section=ai]').click();
 assert.equal(await other.locator('#mimo-key').count(),0);
 assert.equal((await reader.request.get(base+'/api/ai/settings')).status(),403);

 await other.locator('#ai-source').fill(example);await other.locator('[data-action=template]').click();
 await other.locator('#ai-preview').waitFor();assert.equal((await req(reader,'/api/trips/'+id)).trip.tickets.length,0);
 assert.equal(mimoCalls,0);assert.deepEqual(errors,[]);
 console.log('Owner, editor, private tickets, template creation, partial apply, cross-trip cleanup, inspection and unsaved memories OK');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
 await rm(dir,{recursive:true,force:true});
}

'use strict';
const {chromium}=require(process.env.RUNNER_TEMP+'/zip-qa/node_modules/playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ORIGIN=process.env.ORIGIN,root=path.resolve('dist'),apiHost='fpgtwgtoqtokpitzlbie.supabase.co';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.pdf':'application/pdf','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,desc){for(let i=0;i<100;i++){if(fn())return;await sleep(50)}throw Error('Missing event: '+desc)}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});
try{
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const p=await browser.newPage({viewport});const events=[],errors=[];let submissions=0,payments=0;
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===ORIGIN){
    if(req.method()!=='GET')throw Error('Unexpected public-site write');
    let rel=decodeURIComponent(u.pathname).replace(/^\/+/,'')||'index.html';if(rel.endsWith('/'))rel+='index.html';
    let f=path.resolve(root,rel);if(!f.startsWith(root+path.sep))return route.abort();
    if(!fs.existsSync(f)&&!path.extname(f))f+='.html';
    if(fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({status:200,contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
    return route.fulfill({status:404,body:'not found'});
   }
   if(u.hostname===apiHost){
    const headers={'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(req.method()!=='POST')return route.fulfill({status:200,headers,body:JSON.stringify({ok:true,ready:true})});
    const q=req.postDataJSON();let r={ok:true,clientRequestId:q.clientRequestId,buildVersion:'2026-10-06-area-v13'};
    if(q.action==='track_public_event')events.push(q);
    else if(q.action==='create_guest_request'){submissions++;if(submissions===1)r={...r,ok:false,code:'OUT_OF_AREA',message:'QA simulated out of area'};else r={...r,requestId:'AKR-20261213-AAAAAAAAAAAAAAAA',guestToken:'A'.repeat(48),canPayNow:false,message:'QA simulated acceptance'};}
    else {payments++;throw Error('Unexpected API action: '+q.action);}
    return route.fulfill({status:200,headers,body:JSON.stringify(r)});
   }
   return route.abort();
  });
  const count=(label,page)=>events.filter(e=>e.actionLabel===label&&(!page||e.page===page)).length;
  await p.goto(ORIGIN+'/',{waitUntil:'load'});await p.locator('[data-view="top"]').waitFor({state:'visible'});
  await until(()=>count('observation_ready','/')===1,'top initialization');await sleep(300);
  assert.equal(count('guest_request_view'),0,'hidden form falsely counted');
  assert.equal(count('request_form_page_view'),0,'hidden form observation falsely counted');
  const service=p.locator('.site-head a[href="#/service"]:visible').first();
  await service.click();await p.locator('[data-view="service"]').waitFor({state:'visible'});
  await until(()=>count('page_view','/service')===1,'service view');assert.equal(count('guest_request_view'),0);
  await p.locator('.site-head a[href="#/request"]:visible').first().click();
  await p.locator('#requestForm').waitFor({state:'visible'});
  await until(()=>count('guest_request_view','/request')===1&&count('request_form_page_view','/request')===1,'actual request view');
  await until(()=>events.filter(e=>e.eventType==='request_cta_click').length>=1&&count('request_navigation_intent','/service')===1,'request CTA');
  await sleep(200);assert.equal(count('guest_request_view','/request'),1,'duplicate view');assert.equal(count('page_view','/request'),1,'duplicate route');
  const submit=p.locator('#requestForm button[type="submit"]').first();
  await submit.click();await until(()=>count('guest_field_invalid')>=1,'browser field validation');assert.equal(submissions,0);
  await p.locator('#customerName').fill('QA DUMMY NEVER LOG');
  await p.locator('#customerEmail').fill('qa-funnel@example.invalid');
  await p.locator('#propertyAddress').fill('青森県青森市QA架空住所');
  for(const id of ['requestRelationship','accessPermission','paymentMethod']){
   const value=await p.locator('#'+id+' option').evaluateAll(a=>a.find(x=>x.value&&!x.disabled)?.value);
   assert(value,'missing selectable option '+id);await p.locator('#'+id).selectOption(value);
  }
  await p.locator('input[name="requestConsent"]').check();
  await until(()=>count('guest_request_start')===1&&events.some(e=>e.actionLabel==='guest_field_input'&&e.value==='customerName'),'input start and field identifier');
  await submit.click();await until(()=>events.some(e=>e.actionLabel==='guest_request_error_reason'&&e.value==='OUT_OF_AREA'),'allowlisted server error');
  assert.equal(submissions,1);
  await submit.click();await until(()=>count('guest_request_accepted')===1,'mock acceptance');assert.equal(submissions,2);
  assert.equal(payments,0,'payment action not permitted');
  const log=JSON.stringify(events);for(const secret of ['QA DUMMY NEVER LOG','qa-funnel@example.invalid','青森県青森市QA架空住所','AKR-20261213-AAAAAAAAAAAAAAAA','A'.repeat(48)])assert(!log.includes(secret),'personal/receipt value leaked');
  assert.equal(errors.length,0,errors.join('; '));
  await p.close();
  // Fresh direct-entry page: no previous router state or form events.
  const q=await browser.newPage({viewport});const direct=[];
  await q.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===ORIGIN){let rel=decodeURIComponent(u.pathname).replace(/^\/+/,'')||'index.html';let f=path.resolve(root,rel);if(!f.startsWith(root+path.sep))return route.abort();if(!fs.existsSync(f)&&!path.extname(f))f+='.html';if(fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({status:200,contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});return route.fulfill({status:404,body:'not found'});}
    if(u.hostname===apiHost){const headers={'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});if(req.method()==='POST'){const data=req.postDataJSON();assert.equal(data.action,'track_public_event');direct.push(data);return route.fulfill({status:200,headers,body:JSON.stringify({ok:true,clientRequestId:data.clientRequestId,buildVersion:'2026-10-06-area-v13'})});}}
    return route.abort();
  });
  await q.goto(ORIGIN+'/#/request',{waitUntil:'load'});await q.locator('#requestForm').waitFor({state:'visible'});await until(()=>direct.filter(e=>e.actionLabel==='guest_request_view').length===1,'direct hash request view');await q.close();
  console.log('REAL_BROWSER_FUNNEL_PASS',viewport.width,'no live API calls; mock submissions',submissions);
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

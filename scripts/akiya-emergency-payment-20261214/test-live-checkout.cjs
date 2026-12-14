const {chromium}=require(process.env.RUNNER_TEMP+'/zip-qa/node_modules/playwright-core');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const origin='https://akiya-pocket-aomori.pages.dev';
const token=crypto.createHmac('sha256',process.env.QA_SEED).update('akiya-private-checkout-qa-20261214-r1').digest('hex');
assert.equal(crypto.createHash('sha256').update(token).digest('hex'),'a8bad33d848d941a39ad72278c29ddb91c4969e0b92d6c89a08cceb0d13b8b14');
console.log('::add-mask::'+token);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  await ctx.addInitScript(t=>{if(location.origin==='https://akiya-pocket-aomori.pages.dev'&&!sessionStorage.getItem('akiya_emergency_intake_retry_v1'))sessionStorage.setItem('akiya_emergency_intake_retry_v1',t)},token);
  const p=await ctx.newPage();
  await p.goto(origin+'/#/request',{waitUntil:'domcontentloaded'});
  await p.locator('#requestForm').waitFor({state:'visible',timeout:30000});
  await p.waitForFunction(()=>document.getElementById('requestForm').dataset.intakeMode==='backup',{},{timeout:30000});
  await p.locator('#customerName').fill('内部QA・実依頼なし');
  await p.locator('#customerEmail').fill('qa-akiya-emergency@example.invalid');
  await p.locator('#propertyAddress').fill('青森県青森市・内部QA（実在物件なし）');
  await p.locator('#requestRelationship').selectOption({label:'所有者本人'});
  await p.locator('#accessPermission').selectOption({label:'所有者本人として頼む'});
  await p.locator('#requestNotes').fill('内部QAのみ・課金禁止');
  await p.locator('#paymentMethod').selectOption('card');
  await p.locator('input[name=requestConsent]').check();
  await p.locator('#requestForm button[type=submit]').click();
  await p.waitForFunction(()=>/EMR-[0-9]{8}-[A-F0-9]{32}/.test(document.getElementById('requestStatus').textContent),{},{timeout:45000});
  const rid=await p.locator('#requestStatus').innerText().then(s=>s.match(/EMR-[0-9]{8}-[A-F0-9]{32}/)[0]);
  console.log('QA_RECEIPT',rid);
  await p.getByRole('link',{name:'最終確認・お支払いへ進む'}).click({timeout:30000});
  await p.locator('#review').waitFor({state:'visible',timeout:45000});
  assert.equal(await p.locator('#rid').innerText(),rid);
  assert((await p.locator('.price').innerText()).includes('3,480'));
  assert(await p.locator('#pay').isDisabled());
  await p.locator('#consent').check();
  const responsePromise=p.waitForResponse(r=>r.url()===origin+'/api/emergency-payment/start'&&r.request().method()==='POST',{timeout:70000});
  await p.locator('#pay').click();
  const response=await responsePromise;
  const body=await response.json();
  console.log('QA_START_HTTP',response.status(),'code',body.code||'ok');
  assert.equal(response.status(),200);
  assert.equal(body.ok,true);assert.equal(body.amountJpy,3480);assert.equal(body.requestId,rid);assert.equal(body.paid,false);
  const url=new URL(body.paymentUrl);assert.equal(url.hostname,'checkout.stripe.com');assert.equal(url.protocol,'https:');
  console.log('::add-mask::'+body.paymentUrl);
  await p.waitForURL(u=>u.hostname==='checkout.stripe.com',{timeout:60000,waitUntil:'domcontentloaded'});
  console.log('QA_STRIPE_HOST_REACHED',new URL(p.url()).hostname);
  // Never populate any card fields or submit any payment.
  const p2=await ctx.newPage();
  await p2.addInitScript(({rid,token})=>{if(location.origin==='https://akiya-pocket-aomori.pages.dev')sessionStorage.setItem('akiya_emergency_payment_'+rid,token)},{rid,token});
  await p2.goto(origin+'/emergency-checkout.html?request_id='+encodeURIComponent(rid),{waitUntil:'domcontentloaded'});
  await p2.locator('#review').waitFor({state:'visible',timeout:45000});
  const second=await p2.evaluate(async ({rid,token})=>{
    const r=await fetch('/api/emergency-payment/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:rid,token,finalConsent:'yes'})});
    return {status:r.status,data:await r.json()};
  },{rid,token});
  assert.equal(second.status,200);assert.equal(second.data.paymentUrl,body.paymentUrl);
  const verified=await p2.evaluate(async ({rid,token})=>{
    const r=await fetch('/api/emergency-payment/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:rid,token})});
    return {status:r.status,data:await r.json()};
  },{rid,token});
  assert.equal(verified.status,200);assert.equal(verified.data.paid,false);assert.equal(verified.data.state,'open');
  console.log('QA_LIVE_CHECKOUT_IDEMPOTENCY_AND_UNPAID_PASS',rid);
 }finally{await browser.close()}
})().catch(e=>{console.error('QA_FAILURE',e.name,String(e.message).replace(/https:\/\/checkout\.stripe\.com\/\S+/g,'[redacted]'));process.exitCode=1});

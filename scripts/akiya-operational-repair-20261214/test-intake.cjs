const {chromium}=require(process.env.RUNNER_TEMP+'/zip-qa/node_modules/playwright-core');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const origin='https://akiya-pocket-aomori.pages.dev',primary='https://fpgtwgtoqtokpitzlbie.supabase.co/functions/v1/',neon='ep-crimson-haze-bivnvjfx.';
const live=process.env.EMERGENCY_LIVE==='1',qaId='EMR-20261214-B56982DC16BB4E1791855034D22D274E',qaToken=crypto.createHash('sha256').update('akiya-internal-qa-20261214-only').digest('hex');
const cors={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,authorization','content-type':'application/json'};
async function run(){
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});
 try{
  for(const [width,routeName,mode] of [[390,'/#/request','backup'],[1280,'/request.html','backup'],[390,'/#/request','normal']]){
   const ctx=await b.newContext({viewport:{width,height:844}}),p=await ctx.newPage();
   let mainPosts=0,backupPosts=0;
   const failures=[];
   p.on('pageerror',e=>failures.push(String(e.message)));
   await p.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.origin===origin){
      if(live)return r.continue();
      const rel=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname).replace(/^\//,'');
      const file=path.resolve('dist',rel);
      if(!file.startsWith(path.resolve('dist')+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404,body:''});
      return r.fulfill({path:file});
    }
    if(url.href.startsWith(primary)){
     const m=r.request().method();
     if(m==='OPTIONS')return r.fulfill({status:204,headers:cors});
     if(m==='GET'){
      const d=mode==='normal'?{ok:true,ready:true,buildVersion:url.pathname.endsWith('payment-api')?'2026-08-18-payment-bridge-r2':'2026-10-06-area-v13',amountJpy:3480}:{message:'exceed_db_size_quota'};
      return r.fulfill({status:mode==='normal'?200:402,headers:cors,body:JSON.stringify(d)});
     }
     let d={};try{d=r.request().postDataJSON()}catch{}
     if(d.action==='create_guest_request'){
      mainPosts++;
      assert.equal(mode,'normal','primary POST during backup');
      return r.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,buildVersion:'2026-10-06-area-v13',clientRequestId:d.clientRequestId,requestId:'AKR-20261214-0123456789ABCDEF0123456789ABCDEF',guestToken:'QA_ONLY_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',canPayNow:false,message:'内部モック確認'})});
     }
     return r.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,buildVersion:'2026-10-06-area-v13',clientRequestId:d.clientRequestId})});
    }
    if(url.hostname.startsWith(neon)){
     if(url.pathname.endsWith('/rpc/emergency_intake_submit')&&r.request().method()==='POST'){
      backupPosts++;
      const d=r.request().postDataJSON();assert.equal(mode,'backup');assert.equal(d.p_token,qaToken);assert.equal(d.p_details.customerEmail,'qa-akiya-emergency@example.invalid');
     }
     return r.continue();
    }
    return r.abort();
   });
   await p.goto(origin+(routeName.startsWith('/#')?'/?akiya_qa=1'+routeName.slice(1):routeName+'?akiya_qa=1'),{waitUntil:'domcontentloaded'});
   await p.locator('#requestForm').waitFor({state:'visible'});
   await p.waitForFunction(m=>document.getElementById('requestForm').dataset.intakeMode===m,mode,{timeout:30000});
   assert.equal(await p.locator('#akiyaEmergencyNotice').isVisible(),mode==='backup'&&!live);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
   if(mode==='backup')await p.evaluate(t=>sessionStorage.setItem('akiya_emergency_intake_retry_v1',t),qaToken);
   await p.locator('#customerName').fill('内部QA・実依頼なし');
   await p.locator('#customerEmail').fill('qa-akiya-emergency@example.invalid');
   await p.locator('#propertyAddress').fill('青森県青森市・内部QA（実在物件なし）');
   await p.locator('#requestRelationship').selectOption({label:'所有者本人'});
   await p.locator('#accessPermission').selectOption({label:'所有者本人として頼む'});
   await p.locator('#requestNotes').fill('内部QAのみ・課金禁止');
   await p.locator('#paymentMethod').selectOption('card');
   await p.locator('input[name=requestConsent]').check();
   await p.locator('#requestForm button[type=submit]').click();
   if(mode==='backup'){
     await p.waitForFunction(id=>document.getElementById('requestStatus').textContent.includes(id),qaId,{timeout:45000});
     assert.equal(mainPosts,0);assert.equal(backupPosts,1);
     assert(await p.locator('#requestForm button[type=submit]').isDisabled());
     if(live){await p.getByRole('link',{name:'最終確認・お支払いへ進む'}).waitFor({state:'visible',timeout:30000});assert(!(await p.locator('#akiyaEmergencyNotice').innerText()).includes('復旧後'));}else assert((await p.locator('#requestStatus').innerText()).includes('契約はまだ成立していません'));
     await p.reload({waitUntil:'domcontentloaded'});
     await p.waitForFunction(id=>document.getElementById('requestStatus').textContent.includes(id),qaId,{timeout:20000});
     assert.equal(backupPosts,1,'reload must not submit again');
   }else{
     await p.waitForFunction(()=>document.getElementById('requestStatus').textContent.includes('AKR-20261214-0123456789ABCDEF0123456789ABCDEF'),{},{timeout:30000});
     assert.equal(mainPosts,1);assert.equal(backupPosts,0);
   }
   assert.equal(failures.length,0,failures.join(';'));await ctx.close();
   console.log('EMERGENCY_BROWSER_PASS',live?'live':'candidate',width,mode,'primaryPosts',mainPosts,'backupPosts',backupPosts);
  }
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
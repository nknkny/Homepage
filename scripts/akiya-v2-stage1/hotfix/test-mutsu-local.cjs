const assert=require('node:assert/strict');
const {chromium}=require(process.env.RUNNER_TEMP+'/mutsu-qa/node_modules/playwright-core');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});try{
 for(const viewport of [{width:320,height:640},{width:390,height:844},{width:768,height:1024},{width:1280,height:800}]){
  const ctx=await browser.newContext({viewport});await ctx.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')&&['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const r=await p.goto('http://127.0.0.1:8765/mutsu-city.html',{waitUntil:'load'});
  assert.equal(r.status(),200);assert.equal(await p.locator('h1').count(),1);assert((await p.locator('.ml-area').innerText()).includes('むつ市'));
  assert((await p.locator('main').innerText()).includes('3,480円'));
  assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),'https://akiya-pocket-aomori.pages.dev/mutsu-city.html');
  const width=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert(width.scroll<=width.client+1,'horizontal overflow '+JSON.stringify(width));
  assert(await p.locator('main a[href="report-sample.html"]').first().isVisible());
  const hero=await p.locator('.ml-hero').boundingBox(),cta=await p.locator('.ml-hero .ml-button').boundingBox(),photo=await p.locator('.ml-photo img').boundingBox();
  assert(cta.y+cta.height<=viewport.height,'CTA below first viewport '+JSON.stringify({cta,viewport}));
  assert(photo.height>=110&&photo.width>=200,'hero visual too small');
  assert(await p.locator('.ml-photo img').evaluate(i=>i.complete&&i.naturalWidth>0),'hero image missing');
  assert.equal(await p.locator('.ml-photos img').count(),4);
  await p.locator('.ml-photos').scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>Array.from(document.querySelectorAll('.ml-photos img')).every(i=>i.complete&&i.naturalWidth>0));
  assert((await p.locator('main').innerText()).replace(/\s/g,'').length<650,'visible main copy too long');
  const faq=p.locator('.ml-faq details').first();assert.equal(await faq.getAttribute('open'),null);
  await faq.locator('summary').click();assert.notEqual(await faq.getAttribute('open'),null);
  await faq.locator('summary').click();
  console.log('MUTSU_VISUAL_METRICS',JSON.stringify({viewport,ctaBottom:Math.round(cta.y+cta.height),heroHeight:Math.round(hero.height),imageHeight:Math.round(photo.height),visibleChars:(await p.locator('main').innerText()).replace(/\s/g,'').length}));
  await p.locator('main a[href="request.html"]').first().click();
  await p.waitForURL('**/request.html');await p.locator('#requestForm').waitFor({state:'visible'});
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log('MUTSU_LOCAL_BROWSER_PASS',viewport.width,'request route, canonical, visible CTA, no overflow or JS errors');
  await ctx.close();
 }
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

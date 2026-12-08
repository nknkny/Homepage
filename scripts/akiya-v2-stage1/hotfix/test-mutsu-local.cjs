const assert=require('node:assert/strict');
const {chromium}=require(process.env.RUNNER_TEMP+'/mutsu-qa/node_modules/playwright-core');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});try{
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const ctx=await browser.newContext({viewport});await ctx.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')&&['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const r=await p.goto('http://127.0.0.1:8765/mutsu-city.html',{waitUntil:'load'});
  assert.equal(r.status(),200);assert.equal(await p.locator('h1').count(),1);assert((await p.locator('h1').innerText()).includes('むつ市'));
  assert((await p.locator('main').innerText()).includes('3,480円'));
  assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),'https://akiya-pocket-aomori.pages.dev/mutsu-city.html');
  const width=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert(width.scroll<=width.client+1,'horizontal overflow '+JSON.stringify(width));
  assert(await p.locator('main a[href="report-sample.html"]').first().isVisible());
  await p.locator('main a[href="request.html"]').first().click();
  await p.waitForURL('**/request.html');await p.locator('#requestForm').waitFor({state:'visible'});
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log('MUTSU_LOCAL_BROWSER_PASS',viewport.width,'request route, canonical, visible CTA, no overflow or JS errors');
  await ctx.close();
 }
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

/* AKIYA_LEGACY_GITHUB_REDIRECT_V1 */
(function(){
  if(location.hostname==='nknkny.github.io'&&location.pathname.startsWith('/Homepage/akiya-pocket/')&&!location.pathname.startsWith('/Homepage/akiya-pocket/control-center/')){
    const tail=location.pathname.slice('/Homepage/akiya-pocket/'.length);
    location.replace('https://akiya-pocket-aomori.pages.dev/'+tail+location.search+location.hash);
  }
})();
(function(){
 const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>Array.from(r.querySelectorAll(s));
 window.AkiyaUI={
  show(box,msg,ok=false){if(!box)return;box.textContent=msg;box.className='status-box show '+(ok?'ok':'bad')},
  busy(btn,on,label){if(!btn)return;if(on){btn.dataset.old=btn.textContent;btn.disabled=true;btn.textContent=label||'送信中…'}else{btn.disabled=false;btn.textContent=btn.dataset.old||btn.textContent}},
  formData(form){const fd=new FormData(form),o={};for(const [k,v] of fd){if(k.endsWith('[]')){const n=k.slice(0,-2);(o[n]??=[]).push(v)}else if(o[k]!==undefined)o[k]=[].concat(o[k],v);else o[k]=v}return o},
  requirePassword(v){return String(v||'').length>=6},
  logout(){AkiyaAPI.setToken('');location.href='member-login.html'}
 };
 $$('.js-logout').forEach(x=>x.addEventListener('click',e=>{e.preventDefault();AkiyaUI.logout()}));
})();
AkiyaUI.initTurnstile=function(form){
 const key=(window.AKIYA_CONFIG&&window.AKIYA_CONFIG.TURNSTILE_SITE_KEY)||'';
 if(!form||!key||form.dataset.turnstileInitialized==='1')return;
 form.dataset.turnstileInitialized='1';
 let slot=form.querySelector('.turnstile-slot');if(!slot){slot=document.createElement('div');slot.className='turnstile-slot';const status=form.querySelector('.status-box');(status||form.lastElementChild).before(slot)}
 let hidden=form.querySelector('input[name="turnstileToken"]');if(!hidden){hidden=document.createElement('input');hidden.type='hidden';hidden.name='turnstileToken';form.append(hidden)}
 const actionByForm={registerForm:'register_member',loginForm:'member_login'},expectedAction=actionByForm[form.id]||'';
 const render=()=>{if(!window.turnstile||form.dataset.turnstileRendered==='1'||!expectedAction)return;form.dataset.turnstileRendered='1';form._akiyaTurnstileWidgetId=window.turnstile.render(slot,{sitekey:key,action:expectedAction,callback:t=>hidden.value=t,'expired-callback':()=>hidden.value='','error-callback':()=>hidden.value=''})};
 if(window.turnstile){render();return}
 if(!document.querySelector('script[data-akiya-turnstile]')){const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;script.dataset.akiyaTurnstile='1';script.onload=()=>AkiyaUI.turnstileForms().forEach(f=>AkiyaUI.initTurnstile(f));document.head.append(script)}
 const timer=setInterval(()=>{if(window.turnstile){clearInterval(timer);render()}},100);setTimeout(()=>clearInterval(timer),15000);
};
AkiyaUI.resetTurnstile=function(form){if(!form)return;const hidden=form.querySelector('input[name="turnstileToken"]');if(hidden)hidden.value='';const id=form._akiyaTurnstileWidgetId;if(window.turnstile&&id!==undefined&&id!==null){try{window.turnstile.reset(id)}catch{}}};
AkiyaUI.turnstileForms=function(){return ['registerForm','loginForm'].map(id=>document.getElementById(id)).filter(Boolean)};
if(window.AkiyaAPI&&typeof AkiyaAPI.submit==='function'){const rawSubmit=AkiyaAPI.submit.bind(AkiyaAPI);AkiyaAPI.submit=async function(){try{return await rawSubmit(...arguments)}finally{AkiyaUI.turnstileForms().forEach(AkiyaUI.resetTurnstile)}}}
document.addEventListener('DOMContentLoaded',()=>AkiyaUI.turnstileForms().forEach(f=>AkiyaUI.initTurnstile(f)));

/* Full-funnel attribution: immutable first touch + per-session touch. */
(function(){
 'use strict';
 const FIRST_TOUCH_KEY='akiya_first_touch_v2',SESSION_TOUCH_KEY='akiya_session_touch_v2',ANON_KEY='akiya_anon_v1',SESSION_KEY='akiya_analytics_session_v1',MAX_AGE_MS=180*24*60*60*1000;
 const cut=(v,n)=>String(v||'').trim().slice(0,n),uid=p=>(window.AkiyaAPI&&AkiyaAPI.uid?AkiyaAPI.uid(p):p+'-'+Date.now().toString(36));
 function safeGet(store,key){try{return store.getItem(key)||''}catch{return''}}function safeSet(store,key,val){try{store.setItem(key,val)}catch{}}
 // Accessing Storage itself can throw in restricted in-app/private browsers.
 function getStorage(name){try{return window[name]||null}catch{return null}}
 const local=getStorage('localStorage'),sessionStore=getStorage('sessionStorage');
 let memoryAnon='',memorySession='';
 function anonymousId(){if(!memoryAnon){memoryAnon=safeGet(local,ANON_KEY)||uid('ANON');safeSet(local,ANON_KEY,memoryAnon);}return memoryAnon.slice(0,100)}
 function sessionId(){if(!memorySession){memorySession=safeGet(sessionStore,SESSION_KEY)||uid('SES');safeSet(sessionStore,SESSION_KEY,memorySession);}return memorySession.slice(0,100)}
 function referrerHost(){try{return document.referrer?new URL(document.referrer).hostname.slice(0,180):''}catch{return''}}
 const campaignLengths={source:100,medium:100,campaign:160,content:160,term:160,partnerCode:100};
 const emailPattern=/[^\s@]+@[^\s@]+\.[^\s@]+/u;
 const mobilePattern=/(?:^|\D)(?:0|\+81[ \t.-]?)[5789]0[ \t.-]?\d{4}[ \t.-]?\d{4}(?!\d)/u;
 function campaignValue(value,length){
   if(typeof value!=='string')return '';
   const text=value.trim();
   const normalized=text.normalize('NFKC');
   return emailPattern.test(normalized)||mobilePattern.test(normalized)?'':text.slice(0,length);
 }
 function cleanTouch(value,fallbackSource='direct'){
   const clean={...value};
   for(const [key,length] of Object.entries(campaignLengths))clean[key]=campaignValue(value[key],length);
   clean.source=clean.source||fallbackSource;
   clean.medium=clean.medium||(clean.source==='direct'?'(none)':'referral');
   return clean;
 }
 function touch(){
   const q=new URLSearchParams(location.search),host=referrerHost();
   const source=host&&host!==location.hostname?cut(host,100):'direct';
   return cleanTouch({capturedAt:Date.now(),source:q.get('utm_source'),medium:q.get('utm_medium'),
     campaign:q.get('utm_campaign'),content:q.get('utm_content'),term:q.get('utm_term'),
     partnerCode:q.get('partner_code')||q.get('partner')||q.get('ref'),
     referrerHost:host,landingPage:cut(location.pathname,240)},source);
 }
 function storedTouch(store,key,maxAge=Infinity){
   const raw=safeGet(store,key);
   let previous=null;
   try{previous=JSON.parse(raw||'null')}catch{}
   const current=previous?.capturedAt&&Date.now()-Number(previous.capturedAt)<maxAge
     ?cleanTouch(previous):touch();
   const encoded=JSON.stringify(current);
   if(encoded!==raw)safeSet(store,key,encoded);
   return current;
 }
 const first=storedTouch(local,FIRST_TOUCH_KEY,MAX_AGE_MS);
 const session=storedTouch(sessionStore,SESSION_TOUCH_KEY);
 function audienceJob(pathname=location.pathname){const p=pathname.toLowerCase();if(p.includes('remote-home'))return'remote_home';if(p.includes('inherited-home'))return'inheritance';if(p.includes('parent-facility'))return'parent_facility';if(p.includes('vacant-home-notice'))return'notice_received';if(p.includes('vacant-home-weeds'))return'weeds_grounds';if(p.includes('after-storm'))return'after_storm';if(p.includes('snow-vacant'))return'snow';if(p.includes('one-time-check'))return'one_time_check';if(p.includes('photo-report')||p.includes('report-sample'))return'report_proof';if(p.includes('checklist'))return'checklist';if(p.includes('register'))return'free_membership';if(p.includes('aomori-city'))return'aomori_city';return'general'}
 function acquisitionPayload(){return{analyticsAnonymousId:anonymousId(),analyticsSessionId:sessionId(),analyticsSource:first.source||'direct',analyticsMedium:first.medium||'(none)',analyticsCampaign:first.campaign||'',analyticsContent:first.content||'',analyticsTerm:first.term||'',analyticsPartnerCode:first.partnerCode||'',analyticsReferrerHost:first.referrerHost||'',analyticsLandingPage:first.landingPage||location.pathname,analyticsSessionSource:session.source||'direct',analyticsSessionMedium:session.medium||'(none)',analyticsSessionCampaign:session.campaign||'',analyticsSessionContent:session.content||'',analyticsSessionTerm:session.term||'',analyticsSessionReferrerHost:session.referrerHost||'',analyticsSessionLandingPage:session.landingPage||location.pathname}}
 // Read the active hash-router view; never use arbitrary hash/query data in telemetry.
 const routeNames=new Set(['top','service','price','flow','faq','about','commercial','request']);
 function logicalPage(){
   const view=document.querySelector('.view[data-view]:not([hidden])');
   const name=view&&view.getAttribute('data-view');
   return name&&routeNames.has(name)?(name==='top'?'/':'/'+name):location.pathname;
 }
 function linkPage(url){
   const name=url.hash.startsWith('#/')?url.hash.slice(2):null;
   if(name!==null&&routeNames.has(name))return name==='top'?'/':'/'+name;
   return url.pathname;
 }
 function eventPayload(eventType,details){details=details||{};return Object.assign({},acquisitionPayload(),{eventType:cut(eventType,80),page:cut(details.page||logicalPage(),240),contentCategory:cut(details.contentCategory,80),contentId:cut(details.contentId,120),actionLabel:cut(details.actionLabel,120),value:details.value===undefined?'':cut(details.value,80),audienceJob:cut(details.audienceJob||audienceJob(),100),anonymousId:anonymousId(),sessionId:sessionId()})}
 async function track(eventType,details){const token=window.AkiyaAPI&&AkiyaAPI.token?AkiyaAPI.token():'';if(!token)return{ok:false,skipped:true};try{return await AkiyaAPI.submit('track_event',Object.assign({sessionToken:token},eventPayload(eventType,details)),20000)}catch{return{ok:false,skipped:true}}}
 async function publicTrack(eventType,details){try{return await AkiyaAPI.submit('track_public_event',eventPayload(eventType,details),20000)}catch{return{ok:false,skipped:true}}}
 function norm(){let p=location.pathname.replace(/\/+$/,'');if(p.endsWith('.html'))p=p.slice(0,-5);return p||'/'}
 window.AkiyaAnalytics={acquisitionPayload,track,publicTrack,anonymousId,sessionId,audienceJob,logicalPage,linkPage};
 document.addEventListener('DOMContentLoaded',()=>{
   const job=audienceJob();let lastPage=null;
   function recordPage(){const page=logicalPage();if(page===lastPage)return;lastPage=page;publicTrack('site_visit',{contentCategory:'funnel',contentId:'site',actionLabel:'page_view',audienceJob:job,page});}
   recordPage();
   const views=document.querySelectorAll('.view[data-view]');
   if(views.length&&typeof MutationObserver==='function'){const observer=new MutationObserver(recordPage);views.forEach(v=>observer.observe(v,{attributes:true,attributeFilter:['hidden']}));}
   window.addEventListener('hashchange',recordPage);
   const p=norm();if(['/remote-home-aomori','/inherited-home-aomori','/parent-facility-home-aomori','/vacant-home-notice-aomori','/vacant-home-weeds-aomori','/vacant-home-after-storm-aomori','/snow-vacant-home-aomori','/aomori-vacant-house-one-time-check'].some(x=>p.endsWith(x)))publicTrack('trigger_page_view',{contentCategory:'intent_landing',contentId:p,actionLabel:'view',audienceJob:job});
   if(p.endsWith('/register'))publicTrack('register_view',{contentCategory:'registration',contentId:'member_registration',actionLabel:'view',audienceJob:job});
   if(p.endsWith('/report-sample')||p.endsWith('/aomori-vacant-house-photo-report')){publicTrack('report_sample_view',{contentCategory:'proof',contentId:p,actionLabel:'view',audienceJob:job});publicTrack('value_engagement',{contentCategory:'proof',contentId:p,actionLabel:'report_view',audienceJob:job})}
   if(p.endsWith('/aomori-vacant-house-checklist'))publicTrack('value_engagement',{contentCategory:'value_first',contentId:'aomori_vacant_house_checklist',actionLabel:'checklist_view',audienceJob:job});
   if(p.endsWith('/aomori-vacant-house-one-time-check'))publicTrack('one_time_check_view',{contentCategory:'service',contentId:'one_time_check',actionLabel:'view',value:'3480',audienceJob:job});
   document.querySelectorAll('a[href]').forEach(a=>a.addEventListener('click',()=>{const href=String(a.getAttribute('href')||'');let target;try{target=new URL(href,location.href)}catch{}if(target&&target.origin===location.origin&&/(?:^|\/)request(?:\.html)?\/?$/.test(linkPage(target))){const details=a.dataset.akiyaIntent==='request'?{contentCategory:'conversion',contentId:'one_time_check',actionLabel:(a.textContent||'').trim(),value:'3480',audienceJob:'one_time_check'}:{contentCategory:'guest_request',contentId:'guest_request',actionLabel:'request_form_link',audienceJob:job};publicTrack('request_cta_click',details);return}if(href.includes('register'))publicTrack('register_cta_click',{contentCategory:'registration',contentId:'member_registration',actionLabel:a.textContent||'cta',audienceJob:job});else if(href.includes('report-sample')||href.includes('photo-report'))publicTrack('trigger_cta_click',{contentCategory:'proof',contentId:'report',actionLabel:a.textContent||'cta',audienceJob:job});else if(href.includes('checklist'))publicTrack('trigger_cta_click',{contentCategory:'value_first',contentId:'checklist',actionLabel:a.textContent||'cta',audienceJob:job});else if(href.includes('one-time-check'))publicTrack('trigger_cta_click',{contentCategory:'service',contentId:'one_time_check',actionLabel:a.textContent||'cta',audienceJob:job})},{passive:true}));
 });
})();

/* Minimal, anonymous, same-origin acquisition transport. No customer fields, query URLs, order IDs or secrets. */
(function(){
 'use strict';
 if(window.AkiyaFunnelTransport)return;
 const get=(s,k)=>{try{return window[s].getItem(k)||''}catch{return ''}};
 const put=(s,k,v)=>{try{window[s].setItem(k,v)}catch{}};
 const uuid=()=>{try{return crypto.randomUUID()}catch{return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')}};
 let aid=get('localStorage','akiya_anon_v1')||'ANON-'+uuid(),sid=get('sessionStorage','akiya_analytics_session_v1')||'SES-'+uuid();
 put('localStorage','akiya_anon_v1',aid);put('sessionStorage','akiya_analytics_session_v1',sid);
 const qa=new URLSearchParams(location.search).get('akiya_qa')==='1'||get('sessionStorage','akiya_funnel_qa_v1')==='1';
 if(qa)put('sessionStorage','akiya_funnel_qa_v1','1');
 const ident=s=>/^[A-Za-z0-9_-]{4,100}$/.test(String(s||''))?String(s):'';
 const code=(s,n=100)=>{s=String(s||'').trim();return /^[A-Za-z0-9_.()/-]+$/.test(s)&&!/\d{7,}/.test(s)&&!/(?:\d[.-]?){10,}/.test(s)?s.slice(0,n):''};
 const page=s=>{s=String(s||'');return /^\/(?:[a-z0-9-]{1,80}(?:\.html)?)?$/.test(s)?s:'/unknown'};
 const fields=new Set(['customerName','customerEmail','customerPhone','propertyAddress','requestRelationship','propertyStatus','accessPermission','requestConsent','preferredDate1','preferredDate2','requestNotes','paymentMethod']);
 function stored(k){try{return JSON.parse(get(k==='akiya_first_touch_v2'?'localStorage':'sessionStorage',k))||{}}catch{return {}}}
 function sanitize(d){
  const t=stored('akiya_session_touch_v2'),f=stored('akiya_first_touch_v2'),label=code(d.actionLabel)||'cta';
  const raw=String(d.value??'');let val='';
  if(fields.has(raw)||/^(?:[0-9]{1,4}|r[0-9]|phone|email|service|price|flow|operator|faq|report|8s_35pct|INVALID_REQUEST|INVALID_FIELDS|DATE_INVALID|RATE_LIMIT|RETRY_CONFLICT|NETWORK|TRANSPORT|UNKNOWN)$/.test(raw))val=raw;
  return {eventId:'EV-'+uuid(),anonymousId:ident(d.analyticsAnonymousId||d.anonymousId)||ident(aid)||'ANON-'+uuid(),sessionId:ident(d.analyticsSessionId||d.sessionId)||ident(sid)||'SES-'+uuid(),eventType:code(d.eventType),page:page(d.page||location.pathname),contentCategory:code(d.contentCategory),contentId:code(d.contentId,120),actionLabel:label,value:val,source:code(d.analyticsSessionSource||t.source)||'direct',medium:code(d.analyticsSessionMedium||t.medium)||'(none)',campaign:code(d.analyticsSessionCampaign||t.campaign,160),referrerHost:code(d.analyticsSessionReferrerHost||t.referrerHost,160),landingPage:page(d.analyticsSessionLandingPage||t.landingPage||location.pathname),firstSource:code(d.analyticsSource||f.source)||'direct',firstMedium:code(d.analyticsMedium||f.medium)||'(none)',firstCampaign:code(d.analyticsCampaign||f.campaign,160),isQa:qa};
 }
 async function send(d){
  const e=sanitize(d||{});try{const r=await fetch('/api/emergency-funnel/event',{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(e)});return await r.json()}catch{return {ok:false,skipped:true}}
 }
 window.AkiyaFunnelTransport={send};
})();
(function(){'use strict';if(!window.AkiyaAPI||typeof AkiyaAPI.submit!=='function')return;const original=AkiyaAPI.submit.bind(AkiyaAPI);AkiyaAPI.submit=function(action,data,timeout){return String(action)==='track_public_event'?window.AkiyaFunnelTransport.send(data):original(action,data,timeout)}})();

/* Checklist micro-commitment and measurable value engagement. */
(function(){
 'use strict';document.addEventListener('DOMContentLoaded',()=>{let path=location.pathname.replace(/\/+$/,'');if(path.endsWith('.html'))path=path.slice(0,-5);if(!path.endsWith('/aomori-vacant-house-checklist'))return;const panel=document.querySelector('.section .panel');if(!panel)return;const boxes=Array.from(panel.querySelectorAll('.choice input[type="checkbox"]'));if(!boxes.length)return;const grid=panel.querySelector('.grid-2'),notice=panel.querySelector('.notice'),actions=panel.querySelector('.form-actions'),primary=actions&&actions.querySelector('a[href*="register"]'),secondary=actions&&actions.querySelector('a[href^="#"]');const progress=document.createElement('div');progress.setAttribute('aria-live','polite');progress.className='check-progress';progress.innerHTML='<p><b id="akiyaChecklistCount">0 / '+boxes.length+' 項目を確認済み</b></p><div class="check-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="'+boxes.length+'" aria-valuenow="0"><span></span></div><p class="small muted">分からない項目は「未確認」のままで構いません。</p>';if(grid)grid.insertAdjacentElement('afterend',progress);else panel.insertBefore(progress,notice||actions||null);if(secondary){secondary.className='small muted';secondary.textContent='まだ保存せず、このまま公開版を続ける'}let firstTracked=false;const update=()=>{const count=boxes.filter(x=>x.checked).length,label=progress.querySelector('#akiyaChecklistCount'),bar=progress.querySelector('[role="progressbar"]'),fill=bar&&bar.querySelector('span');if(label)label.textContent=count+' / '+boxes.length+' 項目を確認済み';if(bar)bar.setAttribute('aria-valuenow',String(count));if(fill)fill.style.width=(100*count/boxes.length)+'%';if(primary)primary.textContent=count>0?count+'項目のチェック状態を無料で保存する':'チェック状態を無料で保存する';if(window.AkiyaAnalytics){AkiyaAnalytics.publicTrack('checklist_progress',{contentCategory:'value_first',contentId:'aomori_vacant_house_checklist',actionLabel:firstTracked?'progress_changed':'first_check',value:String(count),audienceJob:'checklist'});if(!firstTracked)AkiyaAnalytics.publicTrack('value_engagement',{contentCategory:'value_first',contentId:'aomori_vacant_house_checklist',actionLabel:'first_check',value:String(count),audienceJob:'checklist'});firstTracked=true}};boxes.forEach(b=>b.addEventListener('change',update));});
})();

/* Brand landing engagement: distinguish a real read from a bare search landing. */
(function(){
 'use strict';
 document.addEventListener('DOMContentLoaded',()=>{
   let path=location.pathname.replace(/\/+$/,'');if(path.endsWith('.html'))path=path.slice(0,-5);if(path!=='/about')return;
   let dwell=false,depth=false,sent=false;
   const send=()=>{if(sent||!dwell||!depth||!window.AkiyaAnalytics)return;sent=true;AkiyaAnalytics.publicTrack('value_engagement',{contentCategory:'brand_trust',contentId:'about',actionLabel:'engaged_read',value:'8s_35pct',audienceJob:'general'});};
   setTimeout(()=>{dwell=true;send()},8000);
   const onScroll=()=>{const doc=document.documentElement,max=Math.max(1,doc.scrollHeight-innerHeight);if(scrollY/max>=0.35){depth=true;removeEventListener('scroll',onScroll);send()}};
   addEventListener('scroll',onScroll,{passive:true});onScroll();
 });
})();

/* Acquisition observation r4: per-view metrics, same event contract, no order/payment changes. */
(function(){
 'use strict';
 const run=()=>{
   const api=window.AkiyaAnalytics;
   if(!api||typeof api.publicTrack!=='function'||window.__akiyaObservationR4)return;
   window.__akiyaObservationR4=true;
   const normalize=p=>p.replace(/\.html$/,'').replace(/\/+$/,'')||'/';
   const getPage=()=>normalize(api.logicalPage());
   const salesPages=new Set(["/","/index","/about","/ai-training-policy","/aomori-city","/aomori-vacant-house-checklist","/aomori-vacant-house-one-time-check","/aomori-vacant-house-photo-report","/commercial","/contact","/faq","/flow","/price","/inherited-home-aomori","/parent-facility-home-aomori","/payment","/privacy","/remote-home-aomori","/report-sample","/service-terms","/service","/snow-vacant-home-aomori","/terms","/vacant-home-after-storm-aomori","/vacant-home-notice-aomori","/vacant-home-weeds-aomori","/request","/checkout","/payment-success","/mutsu-city"]);
   if(!salesPages.has(getPage()))return;
   const safeFields=new Set(['customerName','customerEmail','customerPhone','propertyAddress','requestRelationship','propertyStatus','accessPermission','requestConsent','preferredDate1','preferredDate2','requestNotes','paymentMethod']);
   const seen=new Set();
   let page=getPage(),visibleMs=0,lastVisible=null,timer=null;
   const send=(label,value='',eventPage=page)=>{
     if(!salesPages.has(eventPage))return;
     const key=eventPage+'|'+label+'|'+value;
     if(seen.has(key))return;seen.add(key);
     try{void Promise.resolve(api.publicTrack('value_engagement',{contentCategory:'funnel_observation',contentId:'r3',actionLabel:label,value:String(value),page:eventPage})).catch(()=>{});}catch{}
   };
   const stop=()=>{if(lastVisible!==null){visibleMs+=performance.now()-lastVisible;lastVisible=null;}if(timer!==null){clearTimeout(timer);timer=null;}};
   const tick=()=>{stop();if(visibleMs>=10000)send('engaged_10s');else start();};
   function start(){if(document.visibilityState!=='visible'||seen.has(page+'|engaged_10s|')||lastVisible!==null)return;lastVisible=performance.now();timer=setTimeout(tick,Math.max(1,10000-visibleMs));}
   function recordView(){
     send('observation_ready','r4');
     const labels={'/service':'service_price_page_view','/price':'service_price_page_view','/flow':'service_flow_page_view','/about':'operator_page_view','/faq':'faq_page_view','/checkout':'checkout_page_view','/payment-success':'payment_return_page_view'};
     if(labels[page])send(labels[page]); // payment return is not proof of payment.
   }
   function routeChange(){const next=getPage();if(next===page)return;stop();if(visibleMs>=10000)send('engaged_10s');page=next;visibleMs=0;recordView();start();}
   const views=document.querySelectorAll('.view[data-view]');
   if(views.length&&typeof MutationObserver==='function'){const observer=new MutationObserver(routeChange);views.forEach(v=>observer.observe(v,{attributes:true,attributeFilter:['hidden']}));}
   window.addEventListener('hashchange',routeChange);
   document.addEventListener('visibilitychange',()=>{stop();start();});
   recordView();start();
   window.addEventListener('scroll',()=>{if(document.visibilityState!=='visible')return;const max=document.documentElement.scrollHeight-innerHeight;if(max<=0)return;const ratio=Math.max(0,scrollY)/max;for(const n of [25,50,75,90])if(ratio>=n/100)send('scroll_depth',String(n));},{passive:true});
   document.addEventListener('click',e=>{
     const target=e.target instanceof Element?e.target.closest('a[href]'):null;if(!target)return;
     const href=target.getAttribute('href')||'';
     if(/^tel:/i.test(href))send('contact_click','phone');
     else if(/^mailto:/i.test(href))send('contact_click','email');
     else {let u;try{u=new URL(href,location.href);}catch{return;}if(u.origin!==location.origin)return;
       const p=normalize(api.linkPage(u));
       if(p==='/service')send('detail_link_click','service');
       else if(p==='/price')send('detail_link_click','price');
       else if(p==='/flow')send('detail_link_click','flow');
       else if(p==='/about')send('detail_link_click','operator');
       else if(p==='/faq')send('detail_link_click','faq');
       else if(p==='/report-sample')send('detail_link_click','report');
       else if(p==='/request')send('request_navigation_intent');
     }
   },{capture:true,passive:true});
   const form=document.getElementById('requestForm');
   if(form)form.addEventListener('invalid',e=>{const field=e.target?.name;if(!form.closest('[hidden]')&&form.getClientRects().length&&safeFields.has(field))send('request_validation_error',field);},true);
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run,{once:true});else run();
})();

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

'use strict';
(async()=>{
 const q=new URLSearchParams(location.search),rid=q.get('request_id')||'';
 const $=id=>document.getElementById(id),status=$('status'),review=$('review'),consent=$('consent'),pay=$('pay'),verify=$('verify');
 const idOk=/^EMR-[0-9]{8}-[A-F0-9]{32}$/.test(rid);
 const get=k=>{try{return sessionStorage.getItem(k)||''}catch{return ''}};
 const key='akiya_emergency_intake_retry_v1';
 const token=idOk&&(get('akiya_emergency_payment_'+rid)||(get(key+'_receipt')===rid?get(key):''));
 const event=(label)=>{try{void window.AkiyaFunnelTransport.send({eventType:'value_engagement',page:'/emergency-checkout.html',contentCategory:'funnel_observation',contentId:'r5',actionLabel:label})}catch{}};
 let busy=false,terminal=false;
 const say=(s,error=false)=>{status.textContent=s;status.dataset.error=String(error)};
 const stop=s=>{terminal=true;pay.disabled=true;consent.disabled=true;say(s)};
 const refresh=()=>{pay.disabled=busy||terminal||!consent.checked;verify.disabled=busy};
 const messages={PAYMENT_UNAVAILABLE:'現在、カード決済を開始できません。仮受付は保存されています。受付番号を添えてお問い合わせください。',REQUEST_NOT_FOUND:'この端末では依頼情報を確認できません。受付番号を添えてお問い合わせください。',REVIEW_REQUIRED:'決済結果の確認が必要です。再決済せず、受付番号を添えてお問い合わせください。',ALREADY_PAID:'既に支払い済みの可能性があります。支払い状況をご確認ください。',CONSENT_REQUIRED:'最終条件への同意を確認してください。'};
 async function call(action,extra={}){
  const r=await fetch('/api/emergency-payment/'+action,{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:rid,token,...extra}),signal:AbortSignal.timeout(45000)});
  const b=await r.json();if(!r.ok||b.ok!==true)throw Error(messages[b.code]||messages.PAYMENT_UNAVAILABLE);if(b.requestId!==rid)throw Error(messages.REVIEW_REQUIRED);return b;
 }
 async function check(){
  busy=true;refresh();try{
   const r=await call('verify');
   if(r.paid===true&&r.state==='paid'&&r.amountJpy===3480&&r.confirmedAt){stop('お支払いと契約成立を確認しました。受付番号：'+rid+'。内容確認後にご案内します。');return;}
   if(r.state==='expired'){stop('決済の有効期限が切れました。二重決済を防ぐため、受付番号を添えてお問い合わせください。');return;}
   say('支払いはまだ確認されていません。');
  }catch(e){say(e.message||messages.PAYMENT_UNAVAILABLE,true)}finally{busy=false;refresh()}
 }
 if(!idOk||!token||!/^[a-f0-9]{64}$/.test(token)){say(messages.REQUEST_NOT_FOUND,true);return;}
 consent.addEventListener('change',refresh);
 verify.addEventListener('click',()=>{if(!busy)void check()});
 pay.addEventListener('click',async()=>{
  if(busy||terminal||!consent.checked)return;busy=true;refresh();event('payment_click');
  try{
   const r=await call('start',{finalConsent:'yes'});
   if(r.paid===true&&r.state==='paid'&&r.confirmedAt){stop('お支払いと契約成立を確認しました。受付番号：'+rid);return;}
   if(r.amountJpy!==3480)throw Error(messages.REVIEW_REQUIRED);
   const u=new URL(r.paymentUrl);if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.username||u.password)throw Error(messages.REVIEW_REQUIRED);
   event('stripe_checkout_handoff');location.assign(u.href);
  }catch(e){say(e.message||messages.PAYMENT_UNAVAILABLE,true);busy=false;refresh()}
 });
 try{
  const v=await call('view');
  if(v.amountJpy!==3480||typeof v.address!=='string')throw Error(messages.REVIEW_REQUIRED);
  $('rid').textContent=rid;$('address').textContent=v.address;$('dates').textContent=[v.date1,v.date2].filter(Boolean).join(' ／ ')||'指定なし';
  review.hidden=false;event('checkout_page_view');if(q.has('result'))event('payment_return_page_view');say('受付内容をご確認ください。');refresh();
  if(v.hasSession||v.state==='paid'||q.has('result'))await check();
 }catch(e){say(e.message||messages.PAYMENT_UNAVAILABLE,true)}
})();
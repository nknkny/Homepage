'use strict';
(async()=>{
 const q=new URLSearchParams(location.search),rid=q.get('request_id')||'';
 const $=id=>document.getElementById(id),status=$('status'),review=$('review'),consent=$('consent'),pay=$('pay'),verify=$('verify');
 const idOk=/^EMR-[0-9]{8}-[A-F0-9]{32}$/.test(rid);
 const get=k=>{try{return sessionStorage.getItem(k)||''}catch{return ''}};
 const key='akiya_emergency_intake_retry_v1';
 const token=idOk&&(get('akiya_emergency_payment_'+rid)||(get(key+'_receipt')===rid?get(key):''));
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
  if(busy||terminal||!consent.checked)return;busy=true;refresh();
  try{
   const r=await call('start',{finalConsent:'yes'});
   if(r.paid===true&&r.state==='paid'&&r.confirmedAt){stop('お支払いと契約成立を確認しました。受付番号：'+rid);return;}
   if(r.amountJpy!==3480)throw Error(messages.REVIEW_REQUIRED);
   const u=new URL(r.paymentUrl);if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.username||u.password)throw Error(messages.REVIEW_REQUIRED);
   location.assign(u.href);
  }catch(e){say(e.message||messages.PAYMENT_UNAVAILABLE,true);busy=false;refresh()}
 });
 try{
  const v=await call('view');
  if(v.amountJpy!==3480||typeof v.address!=='string')throw Error(messages.REVIEW_REQUIRED);
  $('rid').textContent=rid;$('address').textContent=v.address;$('dates').textContent=[v.date1,v.date2].filter(Boolean).join(' ／ ')||'指定なし';
  review.hidden=false;say('受付内容をご確認ください。');refresh();
  if(v.hasSession||v.state==='paid'||q.has('result'))await check();
 }catch(e){say(e.message||messages.PAYMENT_UNAVAILABLE,true)}
})();
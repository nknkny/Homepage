'use strict';
(function(){
 const box=document.getElementById('paymentStatus'),actions=document.getElementById('paymentActions');
 if(!box||!actions)return;
 function funnel(type,label){try{const a=window.AkiyaAnalytics;if(a&&typeof a.publicTrack==='function')void Promise.resolve(a.publicTrack(type,{contentCategory:'guest_checkout',contentId:'guest_checkout',actionLabel:label})).catch(()=>{});}catch{}}
 const read=k=>{try{return sessionStorage.getItem(k)||''}catch{return ''}};
 const valid=(r,t)=>/^AKR-[0-9]{8}-[A-F0-9]{16,64}$/.test(r)&&/^[A-Za-z0-9_-]{32,180}$/.test(t);
 let rid=new URLSearchParams(location.search).get('request_id')||read('akiya_pending_guest_request_id'),token=read('akiya_guest_'+rid),busy=false;
 const add=(parent,tag,label,cls)=>{const el=document.createElement(tag);if(label)el.textContent=label;if(cls)el.className=cls;parent.appendChild(el);return el};
 const panel=add(box.parentElement,'section','','panel');
 const heading=add(panel,'h2','依頼状況と報告書');
 const note=add(panel,'p','受付情報は第三者に共有しないでください。報告書は支払いが確認され、作成が完了した後に表示されます。');
 const recovery=add(panel,'input','','');recovery.type='password';recovery.autocomplete='off';recovery.maxLength=280;recovery.placeholder='保存した照合情報を貼り付け';recovery.setAttribute('aria-label','受付照合情報');
 const restore=add(panel,'button','照合情報で確認','btn btn-secondary');restore.type='button';
 const refresh=add(panel,'button','状況を再確認','btn btn-primary');refresh.type='button';
 const save=add(panel,'button','照合情報をコピー','btn btn-secondary');save.type='button';save.hidden=true;
 const feedback=add(panel,'p','','status-box');feedback.setAttribute('aria-live','polite');
 const report=add(panel,'div','','');report.hidden=true;
 const summary=add(report,'p','','');const link=add(report,'a','報告書を開く','btn btn-primary');link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';
 function hideReport(){report.hidden=true;summary.textContent='';link.removeAttribute('href')}
 async function check(retries=1){
  if(busy)return;hideReport();save.hidden=true;
  if(!valid(rid,token)){AkiyaUI.show(box,'保存した照合情報があれば、下の欄に貼り付けてください。二重決済はしないでください。');actions.classList.remove('hidden');return}
  busy=true;refresh.disabled=restore.disabled=true;feedback.textContent='';
  try{
   let result=null;
   for(let i=0;i<retries;i++){
    try{const r=await AkiyaAPI.submit('verify_guest_payment',{requestId:rid,guestToken:token},20000);if(r.ok){result=r;if(r.paid||r.paymentStatus==='refunded'||r.paymentStatus==='partially_refunded')break}}catch{}
    if(i+1<retries)await new Promise(resolve=>setTimeout(resolve,1800))
   }
   if(!result){AkiyaUI.show(box,'受付情報を照合できません。内容を確認し、再度お試しください。');return}
   try{sessionStorage.setItem('akiya_guest_'+rid,token);sessionStorage.setItem('akiya_pending_guest_request_id',rid)}catch{}
   recovery.value='';save.hidden=false;
   if(!result.paid){AkiyaUI.show(box,'受付番号：'+rid+'。'+(['refunded','partially_refunded'].includes(result.paymentStatus)?'返金済み、または返金の確認が必要です。':'お支払いはまだ確認できていません。')+'二重決済はしないでください。');funnel('value_engagement','guest_payment_unconfirmed');return}
   AkiyaUI.show(box,'支払い確認済みです。受付番号：'+rid+'。契約が成立しました。',true);
   funnel('value_engagement','guest_payment_verified_ui');
   const r=await AkiyaAPI.submit('get_guest_report',{requestId:rid,guestToken:token},20000);
   if(!r.ok){feedback.textContent='報告書を確認できませんでした。再確認してください。';return}
   if(!r.ready){feedback.textContent='報告書はまだ受け取れません。作成完了後に再確認してください。';return}
   const u=new URL(r.reportUrl);if(u.protocol!=='https:'||u.username||u.password)throw Error('invalid report link');
   summary.textContent=String(r.summary||'')+'（写真 '+Number(r.photoCount||0)+' 枚）';link.href=u.toString();report.hidden=false;feedback.textContent='報告書が完成しています。';
  }catch{feedback.textContent='照合中に通信エラーが発生しました。再確認してください。'}
  finally{busy=false;refresh.disabled=restore.disabled=false;actions.classList.remove('hidden')}
 }
 restore.addEventListener('click',()=>{const parts=recovery.value.trim().split(':');if(parts.length!==2||!valid(parts[0],parts[1])){feedback.textContent='照合情報の形式を確認してください。';return}rid=parts[0];token=parts[1];recovery.value='';void check()});
 refresh.addEventListener('click',()=>void check());
 save.addEventListener('click',async()=>{if(!valid(rid,token))return;try{await navigator.clipboard.writeText(rid+':'+token);feedback.textContent='照合情報をコピーしました。安全な場所に保存してください。'}catch{recovery.value=rid+':'+token;recovery.focus();recovery.select();feedback.textContent='選択した照合情報をコピーして安全な場所に保存してください。'}});
 funnel('trigger_page_view','guest_payment_return');void check(3);
})();

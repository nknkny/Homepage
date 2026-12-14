'use strict';
(function(){
  const f=document.getElementById('requestForm'), status=document.getElementById('requestStatus');
  if(!f||!status)return;
  const primary='https://fpgtwgtoqtokpitzlbie.supabase.co/functions/v1/';
  const auth='https://ep-crimson-haze-bivnvjfx.neonauth.c-5.ap-southeast-1.aws.neon.tech/akiyadb/auth';
  const api='https://ep-crimson-haze-bivnvjfx.apirest.c-5.ap-southeast-1.aws.neon.tech/akiyadb/rest/v1';
  const key='akiya_emergency_intake_retry_v1';
  let payReady=false,mode='checking',probePromise=null,probeAt=0,active=false,finished=false,allowNext=false,memoryToken='',normalAttempted=false,backupAttempted=false;
  const receiptKey=key+'_receipt';
  function readStorage(k){try{return sessionStorage.getItem(k)||''}catch{return ''}}
  function writeStorage(k,v){try{sessionStorage.setItem(k,v)}catch{}}
  function removeStorage(k){try{sessionStorage.removeItem(k)}catch{}}
  normalAttempted=/^[a-f0-9]{64}$/.test(readStorage('akiya_guest_request_retry_v1'));
  backupAttempted=/^[a-f0-9]{64}$/.test(readStorage(key));
  const allowed=['customerName','customerEmail','customerPhone','propertyAddress','requestRelationship','accessPermission','preferredDate1','preferredDate2','propertyStatus','requestNotes','requestConsent','website'];
  const notice=document.createElement('div');
  notice.id='akiyaEmergencyNotice';
  notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');notice.hidden=true;
  notice.className='req-sec';
  const title=document.createElement('strong');title.textContent='オンライン受付の臨時対応';
  const copy=document.createElement('p');
  copy.textContent='現在、通常の受付・決済システムに一時的な障害が発生しています。下のフォームからご依頼をお預かりできます。料金はかからず、契約はまだ成立しません。お支払い方法は復旧後にご案内します。';
  const contact=document.createElement('p');
  const mail=document.createElement('a');mail.href='mailto:akiyapocket@gmail.com?subject='+encodeURIComponent('空家ポケット 臨時依頼');mail.textContent='メールで依頼する';
  const phone=document.createElement('a');phone.href='tel:09010643213';phone.textContent='090-1064-3213';
  contact.append(mail,document.createTextNode(' ／ 電話：'),phone,document.createTextNode('（平日9:00～18:00）'));
  notice.append(title,copy,contact);f.before(notice);
  const unavailableCopy=copy.textContent;
  const event=(label,value='')=>{try{void window.AkiyaAnalytics?.publicTrack('value_engagement',{contentCategory:'guest_request',contentId:'guest_request',actionLabel:label,value})}catch{}};
  const button=f.querySelector('button[type="submit"]'),normalLabel=button?.textContent||'この内容で送る';
  function showMode(next){
    if(finished)return;mode=next;
    f.dataset.intakeMode=next;
    notice.hidden=next!=='backup'||payReady;
    title.textContent=payReady?'お申し込み':'オンライン受付の臨時対応';copy.textContent=payReady?'受付内容の最終確認後にカードでお支払いいただけます。':unavailableCopy;
    if(button)button.textContent=next==='backup'&&!payReady?'この内容で仮受付する':normalLabel;
  }
  function message(text,ok){if(window.AkiyaUI&&typeof AkiyaUI.show==='function')AkiyaUI.show(status,text,!!ok);else status.textContent=text;status.scrollIntoView({behavior:'smooth',block:'center'});}
  function busy(value){if(button){button.disabled=value;if(!finished)button.textContent=value?'通信中…':(mode==='backup'&&!payReady?'この内容で仮受付する':normalLabel);}}
  async function timed(url,init,ms){const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),ms);try{return await fetch(url,{...init,signal:ctrl.signal,cache:'no-store',credentials:'omit'})}finally{clearTimeout(timer)}}
  async function paymentReady(){try{const r=await timed('/api/emergency-payment/health',{method:'GET'},15000);if(!r.ok)return false;const h=await r.json();return h.ok===true&&h.ready===true&&h.build==='emergency-payment-v1'&&h.amountJpy===3480}catch{return false}}
  async function primaryReady(){
    try{
      const results=await Promise.all(['akiya-pocket-api','akiya-pocket-payment-api'].map(async slug=>{
        const r=await timed(primary+slug,{method:'GET'},5000);
        if(!r.ok)return false;
        const d=await r.json();
        return d.ok===true&&d.ready===true&&typeof d.buildVersion==='string'&&(slug!=='akiya-pocket-payment-api'||d.amountJpy===3480);
      }));
      return results.every(Boolean);
    }catch{return false}
  }
  async function probe(force=false){
    if(backupAttempted){payReady=await paymentReady();showMode('backup');return 'backup'}
    if(probePromise)return probePromise;
    if(!force&&probeAt&&Date.now()-probeAt<15000)return mode;
    probePromise=(async()=>{const [ok,ready]=await Promise.all([primaryReady(),paymentReady()]);payReady=ready;probeAt=Date.now();showMode(ok?'normal':'backup');return mode;})();
    try{return await probePromise}finally{probePromise=null}
  }
  function visible(){return !f.closest('[hidden]')&&f.getClientRects().length>0;}
  function checkVisible(){if(visible()&&!finished&&!active)void probe()}
  window.addEventListener('hashchange',checkVisible);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkVisible()});
  const view=f.closest('.view[data-view]');
  if(view&&typeof MutationObserver==='function')new MutationObserver(checkVisible).observe(view,{attributes:true,attributeFilter:['hidden']});
  checkVisible();
  function token(){
    let t=memoryToken;
    try{t=sessionStorage.getItem(key)||t}catch{}
    if(!/^[a-f0-9]{64}$/.test(t||'')){const b=new Uint8Array(32);crypto.getRandomValues(b);t=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');}
    memoryToken=t;try{sessionStorage.setItem(key,t)}catch{}
    return t;
  }
  function detail(){
    const fd=new FormData(f),p={};
    for(const name of allowed)p[name]=String(fd.get(name)||'');
    return p;
  }
  const errors={
    INVALID_REQUEST:'入力内容をご確認ください。',
    INVALID_FIELDS:'必須項目・メールアドレス・青森市またはむつ市の住所をご確認ください。',
    DATE_INVALID:'希望日をご確認ください。',
    RATE_LIMIT:'受付が混み合っています。時間をおいて再度お試しいただくか、上の電話・メールへご連絡ください。',
    RETRY_CONFLICT:'前回送信した内容と異なります。二重受付を防ぐため、上の電話・メールへご連絡ください。'
  };
  async function backup(){
    const details=detail(),retry=token();backupAttempted=true;
    const a=await timed(auth+'/token/anonymous',{method:'GET'},15000);
    if(!a.ok)throw Error('AUTH');
    const j=await a.json(),jwt=j.token||j.access_token||j.data?.token;
    if(typeof jwt!=='string'||jwt.split('.').length!==3)throw Error('AUTH');
    const r=await timed(api+'/rpc/emergency_intake_submit',{method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify({p_token:retry,p_details:details})},20000);
    if(!r.ok)throw Error('TRANSPORT');
    const d=await r.json();
    if(d.ok!==true){message(errors[d.code]||'仮受付できませんでした。上の電話・メールへご連絡ください。');return;}
    if(!/^EMR-[0-9]{8}-[A-F0-9]{32}$/.test(d.requestId||'')||d.status!=='provisional'||d.payment!=='not_charged')throw Error('RESPONSE');
    event('guest_request_accepted');acceptReceipt(d.requestId);
  }
  function acceptReceipt(id){
    finished=true;f.dataset.intakeMode='accepted';writeStorage(receiptKey,id);
    notice.hidden=false;
    for(const el of f.querySelectorAll('input,select,textarea,button'))el.disabled=true;
    if(button)button.textContent='仮受付済み';
    message('ご依頼を仮受付しました。受付番号：'+id+'。お支払い・契約はまだ成立していません。内容確認後にご案内します。',true);
    const capability=readStorage(key)||memoryToken;
    if(/^[a-f0-9]{64}$/.test(capability||'')){
      const paymentKey='akiya_emergency_payment_'+id;
      writeStorage(paymentKey,capability);
      // Never put the capability token in a URL or transmit it in analytics.
      if(readStorage(paymentKey)===capability)void (async()=>{
        try{
          const response=await timed('/api/emergency-payment/health',{method:'GET'},15000);
          if(!response.ok)return;
          const h=await response.json();
          if(h.ok!==true||h.ready!==true||h.build!=='emergency-payment-v1'||h.amountJpy!==3480)return;
          title.textContent='受付内容を保存しました';copy.textContent='最終確認の後、カードでお支払いいただけます。';
          if(button)button.textContent='受付済み';message('受付番号：'+id+'。最終確認・お支払いへお進みください。お支払い完了までは契約は成立しません。',true);
          const link=document.createElement('a');link.className='btn btn-cta';link.textContent='最終確認・お支払いへ進む';
          link.href='/emergency-checkout.html?request_id='+encodeURIComponent(id);link.addEventListener('click',()=>event('checkout_navigation_intent'));
          notice.append(link);
        }catch{/* Preserve the confirmed provisional receipt if payment is unavailable. */}
      })();
    }
    const fresh=document.createElement('button');fresh.type='button';fresh.className='btn btn-ghost';fresh.textContent='別の依頼を開始する';fresh.addEventListener('click',()=>{removeStorage(key);removeStorage(receiptKey);location.reload()});notice.append(fresh);
  }
  const savedReceipt=readStorage(receiptKey);
  if(/^EMR-[0-9]{8}-[A-F0-9]{32}$/.test(savedReceipt))acceptReceipt(savedReceipt);
  function rejectUncertain(){showMode('backup');message('以前の送信結果が未確認です。二重受付を防ぐため、上の電話・メールへご連絡ください。');}
  // Intercept before the original form handler. A confirmed healthy primary is handled exactly as before.
  // Once a primary submission has begun, do not switch automatically: its result may be unknown.
  f.addEventListener('submit',async ev=>{
    if(allowNext){allowNext=false;normalAttempted=true;return}
    if(finished||active){ev.preventDefault();ev.stopImmediatePropagation();return}
    ev.preventDefault();ev.stopImmediatePropagation();
    if(!f.reportValidity())return;
    active=true;busy(true);let delegated=false;
    try{
      const chosen=await probe(true);
      if(normalAttempted&&chosen!=='normal'){rejectUncertain();return}
      if(chosen==='normal'){
        active=false;busy(false);allowNext=true;delegated=true;
        try{f.requestSubmit(ev.submitter||button||undefined)}finally{allowNext=false}
        return;
      }
      // No normal request was posted, so the isolated backup cannot duplicate a primary submission from this attempt.
      event('guest_request_submit');await backup();
    }catch{
      showMode('backup');
      message('通信結果を確認できませんでした。入力内容は残っています。同じ内容で再度お試しいただくか、上の電話・メールへご連絡ください。');
    }finally{active=false;if(!finished&&!delegated)busy(false)}
  },true);
})();
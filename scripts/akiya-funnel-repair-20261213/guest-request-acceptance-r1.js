'use strict';
(function(){
  const f=document.getElementById('requestForm'),status=document.getElementById('requestStatus');
  if(!f)return;
  // Use existing server-allowed event names, with a separate guest funnel category.
  // Never include customer input, address, email, request ID or guest token.
  function funnel(type,label,value){try{const a=window.AkiyaAnalytics;if(a&&typeof a.publicTrack==='function')void Promise.resolve(a.publicTrack(type,{contentCategory:'guest_request',contentId:'guest_request',actionLabel:label,value:value||''})).catch(()=>{});}catch{}}
  const errorCodes=new Set(['INVALID_REQUEST','CONTACT_REQUIRED','PHONE_INVALID','REQUEST_REQUIRED','OUT_OF_AREA','DATE_INVALID','INVALID_RETRY_TOKEN','RETRY_CONFLICT','RATE_LIMIT','SAVE_FAILED','API_NOT_DEPLOYED','SITE_ORIGIN_MISMATCH','API_VERSION_MISMATCH','RESPONSE_ID_MISMATCH','INVALID_API_RESPONSE']);
  const allowedFields=new Set(['customerName','customerEmail','customerPhone','propertyAddress','requestRelationship','propertyStatus','accessPermission','preferredDate1','preferredDate2','requestNotes','paymentMethod','requestConsent']);
  const fieldEvents=new Set();
  function fieldEvent(label,ev){if(!formVisible()||ev.isTrusted===false)return;const name=ev.target?.name;if(!allowedFields.has(name))return;const key=label+'|'+name;if(fieldEvents.has(key))return;fieldEvents.add(key);funnel('value_engagement',label,name);}
  // Only names from the whitelist are recorded, never customer field contents.
  f.addEventListener('focusin',ev=>fieldEvent('guest_field_focus',ev));
  f.addEventListener('change',ev=>fieldEvent('guest_field_change',ev));
  f.addEventListener('invalid',ev=>fieldEvent('guest_field_invalid',ev),true);
  let started=false,submitting=false,accepted=false;
  const RETRY_KEY='akiya_guest_request_retry_v1';
  function retryToken(){let token=sessionStorage.getItem(RETRY_KEY);if(!/^[a-f0-9]{64}$/.test(token||'')){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);token=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');sessionStorage.setItem(RETRY_KEY,token)}return token}
  // This form is mounted even when the home view is active. Track only rendered, visible views.
  function formVisible(){return document.visibilityState==='visible'&&!f.closest('[hidden]')&&f.getClientRects().length>0;}
  let wasVisible=false;
  function observeForm(){
    const visible=formVisible();
    if(visible&&!wasVisible){
      funnel('trigger_page_view','guest_request_view');
      try{const a=window.AkiyaAnalytics;if(a&&typeof a.publicTrack==='function')void Promise.resolve(a.publicTrack('value_engagement',{contentCategory:'funnel_observation',contentId:'r3',actionLabel:'request_form_page_view'})).catch(()=>{});}catch{}
    }
    wasVisible=visible;
  }
  const view=f.closest('.view[data-view]');
  if(view&&typeof MutationObserver==='function')new MutationObserver(observeForm).observe(view,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('hashchange',observeForm);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')observeForm();});
  observeForm();
  function startInput(ev){if(!started&&formVisible()&&ev.isTrusted!==false){started=true;funnel('value_engagement','guest_request_start');}}
  f.addEventListener('input',ev=>{startInput(ev);fieldEvent('guest_field_input',ev);});
  f.addEventListener('change',startInput);
  const KEY='akiya_customer_prefill_v1',DAYS=180,fields=['customerName','customerEmail','customerPhone','propertyAddress','requestRelationship','propertyStatus'];
  const banner=document.getElementById('savedInfoBanner'),remember=document.getElementById('rememberDetails');
  const get=(key)=>{try{return localStorage.getItem(key)}catch{return null}};
  const del=()=>{try{localStorage.removeItem(KEY)}catch{}};
  function readSaved(){
    try{const v=JSON.parse(get(KEY)||'null');if(!v||v.version!==1||!v.savedAt||Date.now()-v.savedAt>DAYS*86400000){del();return null}
      if(!v.data||typeof v.data!=='object')return null;return v.data;
    }catch{return null}
  }
  function fill(data){
    for(const key of fields){const el=f.elements.namedItem(key);if(!el||!Object.hasOwn(data,key))continue;
      const value=String(data[key]??'').slice(0,240);
      if(el.tagName==='SELECT'){if(Array.from(el.options).some(x=>x.value===value))el.value=value}
      else el.value=value;
    }
  }
  let previous=readSaved();
  if(remember)remember.checked=false;
  if(previous&&banner)banner.hidden=false;
  document.getElementById('reuseSavedInfo')?.addEventListener('click',()=>{const v=readSaved();if(v){fill(v);AkiyaUI.show(status,'前回の情報を入力しました。内容をご確認ください。',true)}});
  document.getElementById('forgetSavedInfo')?.addEventListener('click',()=>{del();previous=null;banner.hidden=true;remember.checked=false;AkiyaUI.show(status,'保存した入力情報を削除しました。現在の入力内容は残っています。',true)});
  function save(){
    if(!remember?.checked){del();return}
    const data={};
    for(const key of fields){const el=f.elements.namedItem(key);if(el)data[key]=String(el.value||'').slice(0,240)}
    try{localStorage.setItem(KEY,JSON.stringify({version:1,savedAt:Date.now(),data}))}catch{}
  }
  f.addEventListener('submit',async function(ev){
    ev.preventDefault();if(accepted||submitting||!f.reportValidity())return;
    submitting=true;funnel('trigger_cta_click','guest_request_submit');
    const btn=f.querySelector('button[type="submit"]');AkiyaUI.busy(btn,true);
    let failureCode='TRANSPORT_OR_CLIENT_ERROR';
    try{
      const data=AkiyaUI.formData(f);
      delete data.rememberDetails;
      if(window.AkiyaAnalytics)Object.assign(data,AkiyaAnalytics.acquisitionPayload());
      data.guestRetryToken=retryToken();
      const r=await AkiyaAPI.submit('create_guest_request',data);
      if(r.ok!==true){failureCode=errorCodes.has(r.code)?r.code:'SERVER_REJECTED_OTHER';throw Error(r.message||'送信に失敗しました。');}
      const {requestId,guestToken}=r;
      if(typeof requestId!=='string'||!/^AKR-[0-9]{8}-[A-F0-9]{16,64}$/.test(requestId)||
         typeof guestToken!=='string'||!/^[A-Za-z0-9_-]{32,180}$/.test(guestToken)){
        failureCode='INVALID_ACCEPTANCE_RESPONSE';throw Error('受付情報を確認できませんでした。入力内容を保持しています。同じフォームで再度お試しください。');
      }
      sessionStorage.setItem('akiya_guest_'+requestId,guestToken);
      sessionStorage.setItem('akiya_pending_guest_request_id',requestId);
      accepted=true;save();
      sessionStorage.removeItem(RETRY_KEY);
      funnel('value_engagement','guest_request_accepted');
      AkiyaUI.show(status,'受付番号 '+requestId+'：'+(r.message||'依頼を受け付けました。'),true);
      if(r.canPayNow===true)location.href='checkout.html?request_id='+encodeURIComponent(requestId);
      else {
        for(const el of f.querySelectorAll('input,select,textarea,button'))el.disabled=true;
        status.scrollIntoView({behavior:'smooth',block:'center'});
      }
    }catch(err){funnel('value_engagement','guest_request_error');funnel('value_engagement','guest_request_error_reason',failureCode);AkiyaUI.show(status,err?.message||'通信に失敗しました。')}
    finally{submitting=false;if(!accepted)AkiyaUI.busy(btn,false)}
  });
})();
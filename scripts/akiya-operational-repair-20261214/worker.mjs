const ORIGIN='https://akiya-pocket-aomori.pages.dev';
const AUTH='https://ep-crimson-haze-bivnvjfx.neonauth.c-5.ap-southeast-1.aws.neon.tech/akiyadb/auth';
const DATA='https://ep-crimson-haze-bivnvjfx.apirest.c-5.ap-southeast-1.aws.neon.tech/akiyadb/rest/v1';
const ACCOUNT='acct_1U0x2KJr5LJIePsM', PRICE='price_1U5fVzJr5LJIePsM8GICPJ2N', AMOUNT=3480;
const BUILD='emergency-payment-v1';
const RID=/^EMR-[0-9]{8}-[A-F0-9]{32}$/, TOKEN=/^[a-f0-9]{64}$/, SESSION=/^cs_live_[A-Za-z0-9_]{10,200}$/, INTENT=/^pi_[A-Za-z0-9]{10,200}$/;
const reply=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const bad=(code,status=400)=>reply({ok:false,code},status);
async function jsonFetch(fetcher,url,init={}){
 const label=url.startsWith(AUTH)?'neon_auth':url.startsWith(DATA)?'neon_data':url.includes('/v1/account')?'stripe_account':url.includes('/v1/prices/')?'stripe_price':'stripe_checkout';
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
 try{
  let r;try{r=await fetcher(url,{...init,signal:ctrl.signal,redirect:'manual'})}catch(e){throw Error(label+'_network')}
  if(!r.ok)throw Error(label+'_'+r.status);
  try{return await r.json()}catch{throw Error(label+'_json')}
 }finally{clearTimeout(timer)}
}
function configured(env){return TOKEN.test(env.AKIYA_EMERGENCY_PAYMENT_SERVICE||'')&&/^(sk|rk)_live_[A-Za-z0-9_]{10,}$/.test(env.AKIYA_STRIPE_LIVE_SECRET_KEY||'')}
async function rpc(env,fetcher,b){
 const a=await jsonFetch(fetcher,AUTH+'/token/anonymous',{headers:{Origin:ORIGIN}});
 const jwt=a.token||a.access_token||a.data?.token;if(typeof jwt!=='string'||jwt.split('.').length!==3)throw Error('neon_auth_token');
 return jsonFetch(fetcher,DATA+'/rpc/emergency_payment_service',{method:'POST',headers:{Origin:ORIGIN,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify({p_service:env.AKIYA_EMERGENCY_PAYMENT_SERVICE,p_action:b.action,p_request_id:b.rid||'',p_token:b.token||'',p_session_id:b.sessionId||'',p_payment_intent:b.intentId||'',p_paid_epoch:b.paidEpoch??null})});
}
async function stripe(env,fetcher,path,form,key){
 const headers={Authorization:'Bearer '+env.AKIYA_STRIPE_LIVE_SECRET_KEY,'Stripe-Version':'2026-09-30.endive'};
 if(form)headers['Content-Type']='application/x-www-form-urlencoded';
 if(key)headers['Idempotency-Key']=key;
 return jsonFetch(fetcher,'https://api.stripe.com/v1/'+path,{method:form?'POST':'GET',headers,body:form?.toString()});
}
async function accountReady(env,fetcher){
 const [a,p]=await Promise.all([stripe(env,fetcher,'account'),stripe(env,fetcher,'prices/'+PRICE)]);
 return a.id===ACCOUNT&&a.charges_enabled===true&&a.payouts_enabled===true&&a.default_currency==='jpy'&&p.id===PRICE&&p.active===true&&p.livemode===true&&p.type==='one_time'&&p.unit_amount===AMOUNT&&p.currency==='jpy'&&p.tax_behavior==='inclusive';
}
function matches(s,rid,sessionId){
 return s?.livemode===true&&s.mode==='payment'&&s.client_reference_id===rid&&s.amount_total===AMOUNT&&s.currency==='jpy'&&s.metadata?.akiya_emergency_checkout===BUILD&&s.metadata?.akiya_request_id===rid&&!s.payment_link&&Array.isArray(s.payment_method_types)&&s.payment_method_types.length===1&&s.payment_method_types[0]==='card'&&SESSION.test(s.id||'')&&(!sessionId||s.id===sessionId);
}
function hosted(s){
 try{const u=new URL(s.url);if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.username||u.password)return '';return u.toString()}catch{return ''}
}
async function lookup(env,fetcher,sid){if(!SESSION.test(sid||''))throw Error('SESSION');return stripe(env,fetcher,'checkout/sessions/'+encodeURIComponent(sid)+'?expand%5B%5D=payment_intent.latest_charge')}
function paidDetails(s){
 const i=s?.payment_intent,c=i?.latest_charge;
 if(s.status!=='complete'||s.payment_status!=='paid'||!i||typeof i!=='object'||!INTENT.test(i.id||'')||i.livemode!==true||i.status!=='succeeded'||i.amount_received!==AMOUNT||i.currency!=='jpy'||!c||typeof c!=='object'||c.livemode!==true||c.paid!==true||c.captured!==true||c.amount!==AMOUNT||c.currency!=='jpy'||c.refunded!==false||c.amount_refunded!==0||c.disputed!==false||c.payment_intent!==i.id||!Number.isInteger(c.created))return null;
 return {intentId:i.id,paidEpoch:c.created};
}
async function verifyPaid(env,fetcher,rid,token,s,view){
 if(!matches(s,rid,view.sessionId))return bad('REVIEW_REQUIRED',409);
 if(s.payment_status==='unpaid'&&s.status==='open')return reply({ok:true,requestId:rid,paid:false,state:'open'});
 if(s.payment_status==='unpaid'&&s.status==='expired')return reply({ok:true,requestId:rid,paid:false,state:'expired'});
 const p=paidDetails(s);if(!p)return bad('REVIEW_REQUIRED',409);
 const r=await rpc(env,fetcher,{action:'confirm',rid,token,sessionId:s.id,...p});
 if(!r.ok||r.state!=='paid'||r.requestId!==rid||!r.confirmedAt)return bad('REVIEW_REQUIRED',409);
 return reply({ok:true,requestId:rid,paid:true,state:'paid',amountJpy:AMOUNT,confirmedAt:r.confirmedAt});
}
async function funnelEvent(req,env,fetcher){
 if(req.method!=='POST'||req.headers.get('Origin')!==ORIGIN||!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return bad('METHOD_OR_ORIGIN',403);
 if(!TOKEN.test(env.AKIYA_EMERGENCY_PAYMENT_SERVICE||''))return bad('UNAVAILABLE',503);
 try{
  const raw=await req.text();if(raw.length>4096)return bad('INVALID');
  const e=JSON.parse(raw);if(!e||typeof e!=='object'||Array.isArray(e))return bad('INVALID');
  const a=await jsonFetch(fetcher,AUTH+'/token/anonymous',{headers:{Origin:ORIGIN}});
  const jwt=a.token||a.access_token||a.data?.token;if(typeof jwt!=='string'||jwt.split('.').length!==3)return bad('UNAVAILABLE',503);
  const d=await jsonFetch(fetcher,DATA+'/rpc/emergency_funnel_event',{method:'POST',headers:{Origin:ORIGIN,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify({p_service:env.AKIYA_EMERGENCY_PAYMENT_SERVICE,p_event:e})});
  return reply(d,d.ok===true?200:d.code==='RATE_LIMIT'?429:400);
 }catch(e){const stage=/^(neon_auth|neon_data)_([1-5][0-9]{2}|network|json)$/.test(e?.message||'')?e.message:'upstream';return reply({ok:false,code:'UNAVAILABLE',stage},503)}
}
export async function handle(req,env,fetcher=(url,init)=>globalThis.fetch(url,init)){
 const u=new URL(req.url),path=u.pathname;
 if(path==='/api/emergency-funnel/event')return u.origin===ORIGIN?funnelEvent(req,env,fetcher):bad('ORIGIN',403);
 if(!path.startsWith('/api/emergency-payment/'))return env.ASSETS.fetch(req);
 if(u.origin!==ORIGIN)return bad('ORIGIN',403);
 if(path==='/api/emergency-payment/health'&&req.method==='GET'){
  if(!TOKEN.test(env.AKIYA_EMERGENCY_PAYMENT_SERVICE||''))return reply({ok:false,ready:false,build:BUILD,stage:'database_binding'},503);
  try{
   const db=await rpc(env,fetcher,{action:'health'});
   if(!db.ok||db.version!==BUILD)return reply({ok:false,ready:false,build:BUILD,stage:'database'},503);
   if(!configured(env))return reply({ok:false,ready:false,build:BUILD,stage:'stripe_binding'},503);
   const ready=await accountReady(env,fetcher);
   return reply({ok:ready,ready,build:BUILD,amountJpy:AMOUNT,stage:ready?'ready':'stripe_account'},ready?200:503);
  }catch(e){const stage=/^(neon_auth|neon_data|stripe_account|stripe_price)_([1-5][0-9]{2}|network|json|token)$/.test(e?.message||'')?e.message:'upstream_network';return reply({ok:false,ready:false,build:BUILD,stage},503)}
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==ORIGIN||!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return bad('METHOD_OR_ORIGIN',403);
 const action=path.slice('/api/emergency-payment/'.length);
 if(!['view','start','verify'].includes(action))return bad('NOT_FOUND',404);
 if(!configured(env))return bad('PAYMENT_UNAVAILABLE',503);
 try{
  const raw=await req.text();if(raw.length>1024)return bad('INVALID');
  const b=JSON.parse(raw);
  const rid=b.requestId,token=b.token;
  if(typeof rid!=='string'||!RID.test(rid)||typeof token!=='string'||!TOKEN.test(token))return bad('INVALID');
  if(!await accountReady(env,fetcher))return bad('PAYMENT_UNAVAILABLE',503);
  let view=await rpc(env,fetcher,{action:'view',rid,token});
  if(!view.ok||view.requestId!==rid||view.amountJpy!==AMOUNT)return bad(view.code==='REQUEST_NOT_FOUND'?'REQUEST_NOT_FOUND':'REVIEW_REQUIRED',409);
  if(action==='view')return reply({ok:true,requestId:rid,address:view.address,date1:view.date1,date2:view.date2,amountJpy:AMOUNT,state:view.state,hasSession:!!view.sessionId});
  if(action==='verify'){
   if(!view.sessionId)return reply({ok:true,requestId:rid,paid:false,state:'unpaid'});
   return await verifyPaid(env,fetcher,rid,token,await lookup(env,fetcher,view.sessionId),view);
  }
  if(b.finalConsent!=='yes')return bad('CONSENT_REQUIRED');
  if(['paid','review'].includes(view.state))return bad(view.state==='paid'?'ALREADY_PAID':'REVIEW_REQUIRED',409);
  view=await rpc(env,fetcher,{action:'reserve',rid,token});
  if(!view.ok||view.requestId!==rid||view.amountJpy!==AMOUNT)return bad('REVIEW_REQUIRED',409);
  let s;
  if(view.sessionId)s=await lookup(env,fetcher,view.sessionId);
  else{
   const exp=Number(view.expiresEpoch);
   if(!Number.isSafeInteger(exp)||exp<=Math.floor(Date.now()/1000)+1800||exp>Math.floor(Date.now()/1000)+86400)return bad('REVIEW_REQUIRED',409);
   const back=ORIGIN+'/emergency-checkout.html?request_id='+encodeURIComponent(rid);
   const form=new URLSearchParams({mode:'payment','line_items[0][price]':PRICE,'line_items[0][quantity]':'1','allowed_payment_method_types[0]':'card',ui_mode:'hosted_page',client_reference_id:rid,success_url:back+'&result=return',cancel_url:back+'&result=cancel','metadata[akiya_emergency_checkout]':BUILD,'metadata[akiya_request_id]':rid,'payment_intent_data[metadata][akiya_emergency_checkout]':BUILD,'payment_intent_data[metadata][akiya_request_id]':rid,'automatic_tax[enabled]':'false','adaptive_pricing[enabled]':'false',expires_at:String(exp)});
   // The same reservation, form and key are used for every retry. After its safe
   // window expires, no replacement payment is issued without operator review.
   const created=await stripe(env,fetcher,'checkout/sessions',form,'akiya-emergency-v1:'+rid);
   if(!matches(created,rid))return bad('REVIEW_REQUIRED',409);
   s=await lookup(env,fetcher,created.id);
   if(!matches(s,rid,created.id))return bad('REVIEW_REQUIRED',409);
   const bound=await rpc(env,fetcher,{action:'bind',rid,token,sessionId:s.id});
   if(!bound.ok||bound.sessionId!==s.id)return bad('REVIEW_REQUIRED',409);
   view=bound;
  }
  if(!matches(s,rid,view.sessionId))return bad('REVIEW_REQUIRED',409);
  if(s.payment_status==='paid'||s.status==='complete')return await verifyPaid(env,fetcher,rid,token,s,view);
  if(s.status!=='open'||s.payment_status!=='unpaid')return bad('REVIEW_REQUIRED',409);
  const url=hosted(s);if(!url)return bad('REVIEW_REQUIRED',409);
  return reply({ok:true,requestId:rid,amountJpy:AMOUNT,paymentUrl:url,paid:false});
 }catch{return bad('PAYMENT_UNAVAILABLE',503)}
}
export default {fetch(req,env){return handle(req,env)}};

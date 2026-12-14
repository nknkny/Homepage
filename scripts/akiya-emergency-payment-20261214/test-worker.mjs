import assert from 'node:assert/strict';
import {handle} from './worker.mjs';
const origin='https://akiya-pocket-aomori.pages.dev',base=origin+'/api/emergency-payment/';
const rid='EMR-20261214-'+'A'.repeat(32),token='b'.repeat(64),service='c'.repeat(64),sid='cs_live_'+'S'.repeat(40),pi='pi_'+'P'.repeat(24);
const env={AKIYA_EMERGENCY_PAYMENT_SERVICE:service,AKIYA_STRIPE_LIVE_SECRET_KEY:'rk_live_mockcredentialonly',ASSETS:{fetch:()=>new Response('static')}};
const now=Math.floor(Date.now()/1000);
const account={id:'acct_1U0x2KJr5LJIePsM',charges_enabled:true,payouts_enabled:true,default_currency:'jpy'};
const price={id:'price_1U5fVzJr5LJIePsM8GICPJ2N',active:true,livemode:true,type:'one_time',unit_amount:3480,currency:'jpy',tax_behavior:'inclusive'};
const fresh=()=>({id:sid,livemode:true,mode:'payment',client_reference_id:rid,amount_total:3480,currency:'jpy',metadata:{akiya_emergency_checkout:'emergency-payment-v1',akiya_request_id:rid},payment_link:null,payment_method_types:['card'],status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/mock-only'});
const paid=()=>({...fresh(),status:'complete',payment_status:'paid',payment_intent:{id:pi,livemode:true,status:'succeeded',amount_received:3480,currency:'jpy',latest_charge:{livemode:true,paid:true,captured:true,amount:3480,currency:'jpy',refunded:false,amount_refunded:0,disputed:false,payment_intent:pi,created:now}}});
let cases=0;
function fixture(opts={}){
 const state={state:'unpaid',sessionId:null,expiresEpoch:now+82800,confirmedAt:null,create:0,bind:0,confirm:0,reserve:0,keys:[],forms:[],calls:0};
 const view=()=>({ok:true,requestId:rid,address:'青森県青森市 内部テスト',date1:'',date2:'',amountJpy:3480,state:state.state,sessionId:state.sessionId,expiresEpoch:state.expiresEpoch,confirmedAt:state.confirmedAt});
 let session=opts.session||fresh();
 const j=x=>Response.json(x);
 const fetcher=async(url,init={})=>{
  state.calls++;
  if(url.includes('/token/anonymous'))return j({token:'a.b.c'});
  if(url.includes('/rpc/emergency_payment_service')){
   const b=JSON.parse(init.body);assert.equal(b.p_service,service);
   if(b.p_action==='health')return j({ok:true,version:'emergency-payment-v1'});
   if(b.p_request_id!==rid||b.p_token!==token)return j({ok:false,code:'REQUEST_NOT_FOUND'});
   if(b.p_action==='view')return j(view());
   if(b.p_action==='reserve'){state.reserve++;state.state=state.sessionId?'open':'reserved';return j(view())}
   if(b.p_action==='bind'){assert.equal(b.p_session_id,sid);state.bind++;state.sessionId=sid;state.state='open';return j(view())}
   if(b.p_action==='confirm'){assert.equal(b.p_session_id,sid);assert.equal(b.p_payment_intent,pi);assert.equal(b.p_paid_epoch,now);state.confirm++;state.state='paid';state.confirmedAt='2026-12-14T02:00:00Z';return j(view())}
  }
  if(url.endsWith('/v1/account'))return j(opts.account||account);
  if(url.includes('/v1/prices/'))return j(opts.price||price);
  if(url.endsWith('/v1/checkout/sessions')&&init.method==='POST'){
   const f=new URLSearchParams(init.body);state.create++;state.keys.push(init.headers['Idempotency-Key']);state.forms.push(f);
   assert.equal(f.get('line_items[0][price]'),price.id);assert.equal(f.get('line_items[0][quantity]'),'1');assert.equal(f.get('client_reference_id'),rid);assert.equal(f.get('automatic_tax[enabled]'),'false');assert.equal(f.get('adaptive_pricing[enabled]'),'false');assert.equal(f.get('allowed_payment_method_types[0]'),'card');assert.equal(f.get('expires_at'),String(state.expiresEpoch));assert(!init.body.includes(token));return j(session);
  }
  if(url.includes('/v1/checkout/sessions/'+sid))return j(session);
  throw Error('unexpected upstream: '+url);
 };
 const req=(action,b={requestId:rid,token},headers={Origin:origin,'Content-Type':'application/json'})=>new Request(base+action,action==='health'?{}:{method:'POST',headers,body:JSON.stringify(b)});
 const call=async(action,b,headers,e=env)=>{const r=await handle(req(action,b,headers),e,fetcher);return {status:r.status,body:await r.json()}};
 return {state,call,setSession:s=>session=s};
}
async function run(name,fn){await fn();cases++;console.log('PASS',name)}
await run('missing Stripe credential fails closed',async()=>{const f=fixture();const r=await f.call('health',undefined,undefined,{...env,AKIYA_STRIPE_LIVE_SECRET_KEY:''});assert.equal(r.status,503);assert.equal(r.body.stage,'stripe_binding');assert.equal(f.state.create,0)});
await run('missing database credential fails closed',async()=>{const f=fixture();const r=await f.call('health',undefined,undefined,{...env,AKIYA_EMERGENCY_PAYMENT_SERVICE:''});assert.equal(r.status,503);assert.equal(f.state.calls,0)});
await run('configured health fixed amount',async()=>{const r=await fixture().call('health');assert.equal(r.status,200);assert.equal(r.body.amountJpy,3480)});
await run('wrong account rejected',async()=>{const f=fixture({account:{...account,id:'acct_other'}});assert.equal((await f.call('health')).status,503);assert.equal(f.state.create,0)});
await run('wrong price rejected',async()=>{const f=fixture({price:{...price,unit_amount:3500}});assert.equal((await f.call('health')).status,503);assert.equal(f.state.create,0)});
await run('cross origin rejected before upstream',async()=>{const f=fixture();assert.equal((await f.call('start',{requestId:rid,token,finalConsent:'yes'},{Origin:'https://other.example','Content-Type':'application/json'})).status,403);assert.equal(f.state.calls,0)});
await run('wrong token rejected',async()=>{const f=fixture();assert.equal((await f.call('start',{requestId:rid,token:'d'.repeat(64),finalConsent:'yes'})).body.code,'REQUEST_NOT_FOUND');assert.equal(f.state.create,0)});
await run('no final consent no reserve or Stripe session',async()=>{const f=fixture();assert.equal((await f.call('start')).body.code,'CONSENT_REQUIRED');assert.equal(f.state.reserve,0);assert.equal(f.state.create,0)});
await run('fixed amount and same session on repeated start',async()=>{const f=fixture();const b={requestId:rid,token,finalConsent:'yes',amountJpy:1};const a=await f.call('start',b);assert.equal(a.status,200);assert.equal(a.body.amountJpy,3480);assert.equal(a.body.paymentUrl,fresh().url);const c=await f.call('start',b);assert.equal(c.body.paymentUrl,a.body.paymentUrl);assert.equal(f.state.create,1);assert.equal(f.state.bind,1);assert.deepEqual(f.state.keys,['akiya-emergency-v1:'+rid])});
await run('expired reservation cannot create new session',async()=>{const f=fixture();f.state.expiresEpoch=now+30;assert.equal((await f.call('start',{requestId:rid,token,finalConsent:'yes'})).body.code,'REVIEW_REQUIRED');assert.equal(f.state.create,0)});
await run('unpaid does not confirm',async()=>{const f=fixture();f.state.sessionId=sid;assert.equal((await f.call('verify')).body.paid,false);assert.equal(f.state.confirm,0)});
await run('verified real Stripe shape confirms matching payment',async()=>{const f=fixture({session:paid()});f.state.sessionId=sid;const r=await f.call('verify');assert.equal(r.body.paid,true);assert.equal(r.body.amountJpy,3480);assert.equal(f.state.confirm,1)});
for(const [name,s] of [
 ['wrong amount',{...paid(),amount_total:1}],
 ['wrong currency',{...paid(),currency:'usd'}],
 ['wrong request',{...paid(),client_reference_id:'EMR-other'}],
 ['wrong metadata',{...paid(),metadata:{}}],
 ['test-mode',{...paid(),livemode:false}],
 ['wrong payment type',{...paid(),payment_method_types:['card','link']}],
 ['refunded',{...paid(),payment_intent:{...paid().payment_intent,latest_charge:{...paid().payment_intent.latest_charge,refunded:true,amount_refunded:3480}}}],
 ['disputed',{...paid(),payment_intent:{...paid().payment_intent,latest_charge:{...paid().payment_intent.latest_charge,disputed:true}}}],
 ['wrong payment intent amount',{...paid(),payment_intent:{...paid().payment_intent,amount_received:1}}],
 ['incomplete charge',{...paid(),payment_intent:{...paid().payment_intent,latest_charge:{...paid().payment_intent.latest_charge,captured:false}}}]
])await run(name+' never confirms',async()=>{const f=fixture({session:s});f.state.sessionId=sid;const r=await f.call('verify');assert.equal(r.status,409);assert.equal(f.state.confirm,0)});
await run('invalid hosted redirect denied',async()=>{const f=fixture({session:{...fresh(),url:'https://other.example/fake'}});assert.equal((await f.call('start',{requestId:rid,token,finalConsent:'yes'})).status,409)});
await run('existing paid request cannot create again',async()=>{const f=fixture({session:paid()});f.state.sessionId=sid;f.state.state='paid';assert.equal((await f.call('start',{requestId:rid,token,finalConsent:'yes'})).body.code,'ALREADY_PAID');assert.equal(f.state.create,0)});
await run('static pass-through',async()=>{const r=await handle(new Request(origin+'/'),env,()=>{throw Error('should not call')});assert.equal(await r.text(),'static')});
console.log('ALL_PAYMENT_BRIDGE_TESTS_PASS',cases);

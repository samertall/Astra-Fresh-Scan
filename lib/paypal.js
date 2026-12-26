import {PACKS} from './core.js';
const error=(message,status=400)=>Object.assign(new Error(message),{status});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idPattern=/^[A-Z0-9]{8,40}$/i;
export function paypalEnabled(e){return Boolean(e.ENABLE_PAYPAL_CHECKOUT==='true'&&e.PAYPAL_CLIENT_ID&&e.PAYPAL_CLIENT_SECRET&&e.PAYPAL_WEBHOOK_ID&&e.PAYPAL_MERCHANT_ID&&e.PUBLIC_APP_URL&&(e.PAYPAL_ENV==='sandbox'&&e.VERCEL_ENV!=='production'&&e.ALLOW_SANDBOX_PAYMENTS==='true'))}
export function inspectOrder(order,userId,merchantId){
  if(order?.intent!=='CAPTURE'||!Array.isArray(order.purchase_units)||order.purchase_units.length!==1)throw error('Invalid payment order.');
  const u=order.purchase_units[0], [app,uid,key,...rest]=(u.custom_id||'').split(':');const p=Object.hasOwn(PACKS,key)?PACKS[key]:null;
  if(app!=='astra'||!uuid.test(uid)||!p||rest.length||u.reference_id!==key||(userId&&uid!==userId)||u.amount?.currency_code!=='USD'||u.amount?.value!==(p.cents/100).toFixed(2)||u.payee?.merchant_id!==merchantId)throw error('Payment details do not match this purchase.');
  return {uid,key,p,unit:u};
}
export function inspectCapture(order,merchantId,userId,captureId){
  const {uid,p,unit}=inspectOrder(order,userId,merchantId);
  if(order.status!=='COMPLETED')throw error('Payment is not completed yet.',409);
  const captures=unit.payments?.captures;
  if(!Array.isArray(captures)||captures.length!==1)throw error('Payment is not completed yet.',409);
  const c=captures[0];if(c.status!=='COMPLETED'||!idPattern.test(c.id||'')||(captureId&&c.id!==captureId)||c.amount?.currency_code!=='USD'||c.amount?.value!==(p.cents/100).toFixed(2))throw error('Payment is not completed yet.',409);
  return {p_user:uid,p_session:'paypal:'+c.id,p_credits:p.credits};
}
export function paypal(e){
  const base=e.PAYPAL_ENV==='live'?'https://api-m.paypal.com':'https://api-m.sandbox.paypal.com';
  let token;
  async function request(path,method='GET',body,requestId){
    if(!token){const r=await fetch(base+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(e.PAYPAL_CLIENT_ID+':'+e.PAYPAL_CLIENT_SECRET).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(10000)});if(!r.ok)throw error('PayPal is temporarily unavailable.',502);token=(await r.json()).access_token}
    const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation',...(requestId?{'PayPal-Request-Id':requestId}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw error('PayPal could not complete this request. Please try again.',502);return r.json();
  }
  function orderPath(id){if(!idPattern.test(id||''))throw error('Invalid order ID.');return '/v2/checkout/orders/'+id}
  return {
    async create(uid,pack){const p=Object.hasOwn(PACKS,pack)?PACKS[pack]:null;if(!p)throw error('Unknown scan pack.');const site=e.PUBLIC_APP_URL.replace(/\/$/,'');const r=await request('/v2/checkout/orders','POST',{intent:'CAPTURE',purchase_units:[{reference_id:pack,custom_id:'astra:'+uid+':'+pack,description:'Astra Fresh Scan · '+p.name,amount:{currency_code:'USD',value:(p.cents/100).toFixed(2)}}],payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',return_url:site+'/?paypal=return#plans',cancel_url:site+'/?paypal=cancel#plans'}}}},crypto.randomUUID());const link=r.links?.find(l=>['payer-action','approve'].includes(l.rel));try{const u=new URL(link.href);if(u.protocol!=='https:'||!['www.paypal.com','www.sandbox.paypal.com'].includes(u.hostname))throw Error();return u.href}catch{throw error('PayPal approval link was unavailable.',502)}},
    async capture(id,uid){const path=orderPath(id);let order=await request(path);inspectOrder(order,uid,e.PAYPAL_MERCHANT_ID);if(order.status==='APPROVED'){await request(path+'/capture','POST',{},'astra-capture-'+id);order=await request(path)}return inspectCapture(order,e.PAYPAL_MERCHANT_ID,uid)},
    async webhook(event,headers){const values=['paypal-auth-algo','paypal-cert-url','paypal-transmission-id','paypal-transmission-sig','paypal-transmission-time'].map(k=>headers[k]);if(values.some(v=>typeof v!=='string'||!v))throw error('Missing webhook signature.');const [auth_algo,cert_url,transmission_id,transmission_sig,transmission_time]=values;const verification=await request('/v1/notifications/verify-webhook-signature','POST',{auth_algo,cert_url,transmission_id,transmission_sig,transmission_time,webhook_id:e.PAYPAL_WEBHOOK_ID,webhook_event:event});if(verification.verification_status!=='SUCCESS')throw error('Invalid webhook signature.');if(event.event_type!=='PAYMENT.CAPTURE.COMPLETED')return null;const id=event.resource?.supplementary_data?.related_ids?.order_id;const order=await request(orderPath(id));return inspectCapture(order,e.PAYPAL_MERCHANT_ID,undefined,event.resource.id)}
  }
}

import {PACKS} from './core.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const getPack=k=>typeof k==='string'&&Object.hasOwn(PACKS,k)?PACKS[k]:null;
export const checkoutId=v=>typeof v==='string'&&uuid.test(v);
const priceId=(e,key)=>key==='market'?e.STRIPE_PRICE_MARKET:e.STRIPE_PRICE_FAMILY;
const liveKey=e=>/^(sk|rk)_live_/.test(e.STRIPE_SECRET_KEY||'');
const testKey=e=>/^(sk|rk)_test_/.test(e.STRIPE_SECRET_KEY||'');
export function stripeEnabled(e){
 const correctMode=e.VERCEL_ENV==='production'?liveKey(e):testKey(e)&&e.ALLOW_SANDBOX_PAYMENTS==='true';
 return Boolean(e.ENABLE_STRIPE_CHECKOUT==='true'&&correctMode&&e.STRIPE_WEBHOOK_SECRET&&e.PUBLIC_APP_URL&&e.STRIPE_PRICE_MARKET&&e.STRIPE_PRICE_FAMILY&&e.STRIPE_AUTOMATIC_TAX==='true'&&['inclusive','exclusive'].includes(e.STRIPE_TAX_BEHAVIOR));
}
export function checkoutParams(e,u,key,attempt){
 const p=getPack(key);if(!p||!checkoutId(attempt)||!checkoutId(u.id))throw new Error('Invalid checkout request');
 const base=e.PUBLIC_APP_URL.replace(/\/$/,'');
 return {mode:'payment',customer_email:u.email,ui_mode:'hosted_page',origin_context:'web',integration_identifier:'hosted_web_0001',line_items:[{price:priceId(e,key),quantity:1}],metadata:{user_id:u.id,pack:key,product:'astra-fresh-scan',attempt},client_reference_id:attempt,automatic_tax:{enabled:true},billing_address_collection:'required',adaptive_pricing:{enabled:false},success_url:base+'/?checkout=success#plans',cancel_url:base+'/#plans'};
}
export function stripeFulfillment(e,s){
 const meta=s?.metadata||{},p=getPack(meta.pack),item=s?.line_items?.data?.[0], tax=s?.total_details?.amount_tax;
 if(!p||!checkoutId(meta.user_id)||!checkoutId(meta.attempt)||s.client_reference_id!==meta.attempt||meta.product!=='astra-fresh-scan'||s.status!=='complete'||s.payment_status!=='paid'||s.mode!=='payment'||s.currency!=='usd'||s.livemode!==liveKey(e)||s.automatic_tax?.enabled!==true||s.automatic_tax?.status!=='complete')return null;
 if(!Number.isSafeInteger(tax)||tax<0||s.total_details?.amount_discount!==0||s.total_details?.amount_shipping!==0||s.line_items?.has_more||s.line_items?.data?.length!==1||item?.quantity!==1||item.price?.id!==priceId(e,meta.pack)||item.price?.unit_amount!==p.cents||item.price?.currency!=='usd'||item.price?.tax_behavior!==e.STRIPE_TAX_BEHAVIOR)return null;
 if(s.amount_total!==(e.STRIPE_TAX_BEHAVIOR==='inclusive'?p.cents:p.cents+tax)||typeof s.id!=='string'||!s.id.startsWith('cs_'))return null;
 return {p_user:meta.user_id,p_session:s.id,p_credits:p.credits};
}

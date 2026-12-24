import {randomBytes} from 'node:crypto';
import {PACKS,isPhoto,cleanReport,photoPrompt} from '../lib/core.js';
import {paypalEnabled,paypal} from '../lib/paypal.js';
const E=process.env, url=()=>E.SUPABASE_URL?.replace(/\/$/,'');
const accounts=()=>Boolean(url()&&E.SUPABASE_PUBLISHABLE_KEY&&(E.SUPABASE_SERVICE_ROLE_KEY||E.ASTRA_CREDIT_SECRET));
const live=()=>accounts()&&E.ENABLE_LIVE_SCANS==='true';
const payments=()=>accounts()&&E.ENABLE_STRIPE_CHECKOUT==='true'&&Boolean(E.STRIPE_SECRET_KEY&&E.STRIPE_WEBHOOK_SECRET&&E.PUBLIC_APP_URL)&&(E.STRIPE_SECRET_KEY.startsWith('sk_live_')||E.STRIPE_SECRET_KEY.startsWith('rk_live_')||(E.VERCEL_ENV!=='production'&&E.ALLOW_SANDBOX_PAYMENTS==='true'));
const pp=()=>accounts()&&paypalEnabled(E);
const json=(res,code,body)=>{res.statusCode=code;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body))};
const err=(msg,status=400)=>Object.assign(new Error(msg),{status});
async function raw(req,limit=3_000_000){const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>limit)throw err('Request too large.',413);chunks.push(c)}return Buffer.concat(chunks)}
async function input(req){if(req.body&&typeof req.body==='object'&&!Buffer.isBuffer(req.body))return req.body;const b=req.body?Buffer.from(req.body):await raw(req);try{return JSON.parse(b.toString())}catch{throw err('Invalid request.')}}
function cookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split(/=(.*)/s).slice(0,2)).filter(a=>a.length===2))}
const cookie=(name,val,age)=>name+'='+encodeURIComponent(val)+'; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age='+age;
function session(res,t){res.setHeader('Set-Cookie',[cookie('astra_access',t.access_token,t.expires_in||3600),cookie('astra_refresh',t.refresh_token,2592000)])}
async function auth(path,body,token){const r=await fetch(url()+'/auth/v1/'+path,{method:body===undefined?'GET':'POST',headers:{apikey:E.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json().catch(()=>({}));return{ok:r.ok,data:j}}
async function current(req,res){if(!accounts())return null;const c=cookies(req);let t=c.astra_access?decodeURIComponent(c.astra_access):null;if(t){const a=await auth('user',undefined,t);if(a.ok&&a.data.email_confirmed_at)return a.data}if(c.astra_refresh){const a=await auth('token?grant_type=refresh_token',{refresh_token:decodeURIComponent(c.astra_refresh)});if(a.ok&&a.data.user?.email_confirmed_at){session(res,a.data);return a.data.user}}return null}
async function rpc(name,args){if(E.ASTRA_CREDIT_SECRET){const r=await fetch(url()+'/functions/v1/astra-credit-service',{method:'POST',headers:{apikey:E.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json','X-Astra-Service-Key':E.ASTRA_CREDIT_SECRET},body:JSON.stringify({name,args})});if(!r.ok)throw err('Credit service unavailable. Try again later.',503);return r.json()}const key=E.SUPABASE_SERVICE_ROLE_KEY;const r=await fetch(url()+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args)});if(!r.ok)throw err('Credit service unavailable. Try again later.',503);return r.json()}
async function scanAI(req,image,mode,days){
  // Explicit OpenAI API key is optional on Vercel: OIDC can authenticate AI Gateway.
  const direct=Boolean(E.OPENAI_API_KEY);const token=direct?E.OPENAI_API_KEY:E.AI_GATEWAY_API_KEY||req.headers['x-vercel-oidc-token']||E.VERCEL_OIDC_TOKEN;
  if(!token)throw err('Vision provider is not configured.',503);
  const model=E.VISION_MODEL||(direct?'gpt-5-mini':'openai/gpt-5-mini');
  const r=await fetch((direct?'https://api.openai.com/v1':'https://ai-gateway.vercel.sh/v1')+'/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:photoPrompt(mode,days)},{role:'user',content:[{type:'text',text:'Analyze this image.'},{type:'image_url',image_url:{url:image}}]}],response_format:{type:'json_object'},max_completion_tokens:2500}),signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw err('AI analysis is temporarily unavailable. Your credit will be restored.',502);
  const j=await r.json();let report;try{report=cleanReport(JSON.parse(j.choices[0].message.content),mode)}catch{throw err('The AI did not return a usable analysis. Your credit will be restored.',502)}return report;
}
async function stripeClient(){const {default:Stripe}=await import('stripe');return new Stripe(E.STRIPE_SECRET_KEY,{apiVersion:'2026-12-16.endive'})}
function trustedOrigin(req){const origin=req.headers.origin;if(!origin)return true;try{return new URL(origin).host===req.headers.host}catch{return false}}
export default async function handler(req,res){
 const action=new URL(req.url,'https://localhost').searchParams.get('action');
 try{
  if(action==='paypal-webhook'){if(req.method!=='POST')return json(res,405,{error:'Method not allowed.'});if(!pp())return json(res,503,{error:'PayPal not configured.'});const event=await input(req);const credit=await paypal(E).webhook(event,req.headers);if(credit)await rpc('astra_fulfill',credit);return json(res,200,{received:true});}
  if(action==='webhook'){
    if(req.method!=='POST')return json(res,405,{error:'Method not allowed.'});if(!payments())return json(res,503,{error:'Payments not configured.'});
    const stripe=await stripeClient();let event;try{event=stripe.webhooks.constructEvent(await raw(req,1_000_000),req.headers['stripe-signature'],E.STRIPE_WEBHOOK_SECRET)}catch{return json(res,400,{error:'Invalid webhook signature.'})}
    if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){const s=event.data.object,p=PACKS[s.metadata?.pack],uid=s.metadata?.user_id;if(s.payment_status==='paid'&&p&&/^[0-9a-f-]{36}$/i.test(uid||'')&&s.currency==='usd'&&s.amount_total===p.cents&&s.mode==='payment'&&s.metadata?.product==='astra-fresh-scan'){await rpc('astra_fulfill',{p_user:uid,p_session:s.id,p_credits:p.credits})}}return json(res,200,{received:true});
  }
  if(req.method==='POST'&&!trustedOrigin(req))return json(res,403,{error:'Invalid request origin.'});
  if(action==='status'&&req.method==='GET'){const u=await current(req,res);return json(res,200,{accounts:accounts(),live:live(),payments:payments()||pp(),paymentMethods:{stripe:payments(),paypal:pp()},user:u?{email:u.email,credits:await rpc('astra_balance',{p_user:u.id})}:null})}
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed.'});
  if(action==='logout'){res.setHeader('Set-Cookie',[cookie('astra_access','',0),cookie('astra_refresh','',0)]);return json(res,200,{ok:true})}
  if(!accounts())return json(res,503,{error:'Account service is not configured yet.'});
  const b=await input(req);
  if(action==='signup'||action==='login'){
    if(typeof b.email!=='string'||typeof b.password!=='string'||b.email.length>254||b.password.length>128||b.password.length<8)throw err('Please enter a valid email and password (8+ characters).');
    const a=await auth(action==='signup'?'signup?redirect_to='+encodeURIComponent(E.PUBLIC_APP_URL||'https://astra-fresh-scan.samertall.com'):'token?grant_type=password',{email:b.email.trim(),password:b.password});if(!a.ok)throw err(action==='signup'?'Could not create account. Check the details or try signing in.':'Could not sign in. Check your email verification and password.',401);if(a.data.access_token&&a.data.user?.email_confirmed_at){session(res,a.data);return json(res,200,{ok:true})}if(action==='signup')return json(res,200,{confirmation:true});throw err('Please verify your email first.',401);
  }
  const u=await current(req,res);if(!u)throw err('Sign in with a verified account first.',401);
  if(action==='scan'){
    if(!live())throw err('Live AI scanning is not activated yet.',503);
    if(!isPhoto(b.image)||!['group','single'].includes(b.mode)||!Number.isInteger(b.days)||b.days<0||b.days>7)throw err('Choose a supported image, scan mode and timing.');
    const id=crypto.randomUUID();const reserved=await rpc('astra_reserve',{p_user:u.id,p_id:id,p_daily_limit:Math.min(500,Math.max(1,Number(E.DAILY_SCAN_LIMIT)||100))});if(reserved!=='ok')throw err(reserved==='empty'?'No scan credits remaining.':'Daily scan capacity reached. Try again tomorrow.',reserved==='empty'?402:429);
    try{const report=await scanAI(req,b.image,b.mode,b.days);await rpc('astra_finish',{p_id:id,p_success:true});return json(res,200,{report})}catch(e){try{await rpc('astra_finish',{p_id:id,p_success:false})}catch{throw err('Analysis failed; contact support to restore the credit.',503)}throw e}
  }
  if(action==='paypal-create'){if(!pp())throw err('PayPal checkout is not activated yet.',503);return json(res,200,{url:await paypal(E).create(u.id,b.pack)});}
  if(action==='paypal-capture'){if(!pp())throw err('PayPal checkout is not activated yet.',503);const credit=await paypal(E).capture(b.orderId,u.id);await rpc('astra_fulfill',credit);return json(res,200,{ok:true});}
  if(action==='checkout'){
    if(!payments())throw err('Paid checkout is not activated yet.',503);const p=PACKS[b.pack];if(!p)throw err('Unknown scan pack.');
    const stripe=await stripeClient();const base=E.PUBLIC_APP_URL.replace(/\/$/,'');const session=await stripe.checkout.sessions.create({mode:'payment',customer_email:u.email,line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:p.cents,product_data:{name:'Astra Fresh Scan · '+p.name}}}],metadata:{user_id:u.id,pack:b.pack,product:'astra-fresh-scan'},success_url:base+'/?checkout=success#plans',cancel_url:base+'/#plans',integration_identifier:'astra-fresh-'+Array.from(randomBytes(8),n=>String.fromCharCode(97+n%26)).join('')});return json(res,200,{url:session.url});
  }
  return json(res,404,{error:'Unknown action.'});
 }catch(e){return json(res,e.status||500,{error:e.status?e.message:'Service temporarily unavailable. Please try again.'})}
}

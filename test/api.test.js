import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import handler from '../api/app.js';
const original=global.fetch, saved={...process.env},uid='11111111-2222-3333-4444-555555555555';
afterEach(()=>{global.fetch=original;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved)});
function setup({visionFails=false,credits=1}={}){
 Object.assign(process.env,{SUPABASE_URL:'https://db.test',SUPABASE_PUBLISHABLE_KEY:'public-test',ASTRA_CREDIT_SECRET:'test-only',ENABLE_LIVE_SCANS:'true',AI_GATEWAY_API_KEY:'mock-vision',ENABLE_STRIPE_CHECKOUT:'false',ENABLE_PAYPAL_CHECKOUT:'false',VISION_MODEL:'openai/gpt-5-mini'});
 delete process.env.OPENAI_API_KEY;
 const calls=[];let available=credits;
 global.fetch=async(url,opt={})=>{const body=opt.body?JSON.parse(opt.body):undefined;calls.push({url,body});
 const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
 if(url.endsWith('/auth/v1/user'))return opt.headers.Authorization==='Bearer valid'?reply({id:uid,email:'test@example.invalid',email_confirmed_at:'2026-01-01'}):reply({},401);
 if(url.includes('/functions/v1/astra-credit-service')){assert.equal(opt.headers['X-Astra-Service-Key'],'test-only');
 if(body.name==='astra_balance')return reply(available);
 if(body.name==='astra_reserve'){assert.equal(body.args.p_user,uid);if(available<=0)return reply('empty');available--;return reply('ok')}
 if(body.name==='astra_finish'){if(!body.args.p_success)available++;return reply(true)}
 }
 if(url.endsWith('/v1/chat/completions')){assert.equal(body.model,'openai/gpt-5-mini');assert.equal(body.messages[1].content[1].type,'image_url');return visionFails?reply({error:'unavailable'},503):reply({choices:[{message:{content:JSON.stringify({produce:'Tomato',count:2,summary:'Two visible tomatoes.',picks:[{label:'Left tomato',quality:'Promising',reason:'Even color',box:[1,2,30,30]}]})}}]})}
 throw Error('Unexpected test request: '+url)};
 return {calls,balance:()=>available};
}
async function request(action,{body,authenticated=false,origin='https://astra.example.test'}={}){
 const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.url='/api/app?action='+action;req.method=body===undefined?'GET':'POST';req.headers={host:'astra.example.test',origin,...(authenticated?{cookie:'astra_access=valid'}:{})};
 let data,headers={};const res={statusCode:200,setHeader(k,v){headers[k]=v},end(s){data=JSON.parse(s)}};
 await handler(req,res);return {status:res.statusCode,data,headers};
}
const photo={image:'data:image/jpeg;base64,YWJj',mode:'group',days:1};
test('verified account has one credit, real route reserves credit, calls vision and returns validated report',async()=>{const s=setup();const balance=await request('status',{authenticated:true});assert.equal(balance.data.user.credits,1);const result=await request('scan',{body:photo,authenticated:true});assert.equal(result.status,200);assert.equal(result.data.report.produce,'Tomato');assert.equal(s.balance(),0);assert.ok(s.calls.some(c=>c.body?.name==='astra_finish'&&c.body.args.p_success));});
test('AI provider failure restores scan credit',async()=>{const s=setup({visionFails:true});const result=await request('scan',{body:photo,authenticated:true});assert.equal(result.status,502);assert.equal(s.balance(),1);assert.ok(s.calls.some(c=>c.body?.name==='astra_finish'&&!c.body.args.p_success));});
test('unverified visitor cannot scan and incurs no AI cost',async()=>{const s=setup();assert.equal((await request('scan',{body:photo})).status,401);assert.equal(s.calls.length,0);});
test('zero credits cannot trigger vision',async()=>{const s=setup({credits:0});assert.equal((await request('scan',{body:photo,authenticated:true})).status,402);assert.ok(s.calls.every(c=>!c.url.includes('chat/completions')));});
test('cross-site requests rejected',async()=>{const s=setup();assert.equal((await request('scan',{body:photo,authenticated:true,origin:'https://other.example'})).status,403);assert.equal(s.calls.length,0);});
test('disabled payment providers reject checkout',async()=>{setup();assert.equal((await request('checkout',{body:{pack:'market'},authenticated:true})).status,503);assert.equal((await request('paypal-create',{body:{pack:'market'},authenticated:true})).status,503);});

// Deploy with verify_jwt=false: verifies a high-entropy server-only shared secret.
const allowed=new Set(['astra_balance','astra_reserve','astra_finish','astra_fulfill']);
const expected=Deno.env.get('ASTRA_CREDIT_HASH') || '__CONFIGURED_HASH__';
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
  if(req.method!=='POST')return json({error:'method'},405);
  const token=req.headers.get('X-Astra-Service-Key')||'';
  if(!/^[a-f0-9]{64}$/.test(token))return json({error:'unauthorized'},401);
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
  const hash=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  let diff=hash.length^expected.length;for(let i=0;i<hash.length;i++)diff|=hash.charCodeAt(i)^(expected.charCodeAt(i)||0);
  if(diff!==0)return json({error:'unauthorized'},401);
  try{
    const {name,args}=await req.json();if(!allowed.has(name)||!args||typeof args!=='object')return json({error:'bad request'},400);
    const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),base=Deno.env.get('SUPABASE_URL');
    const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key!,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args)});
    if(!r.ok)return json({error:'database error'},502);return json(await r.json());
  }catch{return json({error:'unavailable'},503)}
});

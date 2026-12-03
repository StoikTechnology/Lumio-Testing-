/**
 * Node 22+ BFF for embedding into an authenticated Lumio/customer server.
 * NOT a standalone login server. identify() must validate the existing customer session.
 * No browser-supplied subject/email is trusted. This file deliberately has no insecure
 * header-based fallback. Redis/database should replace the in-memory demo session map.
 */
import {createHash,createHmac,randomBytes} from "node:crypto";

export function bridgeProof(secret,body,stamp=String(Math.floor(Date.now()/1000)),nonce=randomBytes(24).toString("hex")){
 const canonical=["POST","/v1/bridge/customer-session",stamp,nonce,createHash("sha256").update(body).digest("hex")].join("\n");
 return {"Content-Type":"application/json","X-Bridge-Time":stamp,"X-Bridge-Nonce":nonce,"X-Bridge-Signature":createHmac("sha256",secret).update(canonical).digest("hex")};
}

export function createMarketplaceBff({gateway,origin,secret,identify,fetcher=fetch}){
 if(!gateway||!origin||!secret||typeof identify!=="function")throw Error("Gateway, origin, secret and authenticated identify() are required");
 const sessions=new Map();
 const reply=(code,message)=>new Response(JSON.stringify({error:message}),{status:code,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 return async function handle(request){
  const path=new URL(request.url).pathname;
  if(!path.startsWith("/api/vehicle-marketplace/"))return reply(404,"Unavailable");
  const identity=await identify(request);
  if(!identity?.subject||!identity?.email)return reply(401,"Sign in to your customer dashboard");
  if(!["GET","POST","PUT"].includes(request.method))return reply(405,"Method unavailable");
  if(request.method!=="GET"&&request.headers.get("origin")!==origin)return reply(403,"Invalid origin");
  let suffix=path.slice("/api/vehicle-marketplace".length);
  if(!(/^\/(marketplace|deals|organisations)$/.test(suffix)||/^\/requests$/.test(suffix)||/^\/deals\/[a-zA-Z0-9-]+(?:\/messages|\/status|\/video-token|\/finance-scenario|\/deposits|\/deposits\/[a-zA-Z0-9-]+\/sandbox-confirm|\/link-broker\/[a-zA-Z0-9-]+|\/offers\/[a-zA-Z0-9-]+\/(?:accept|decline))?$/.test(suffix)||/^\/anika\/vehicle\/[a-zA-Z0-9-]+$/.test(suffix)||/^\/broker-authority(?:\/[a-zA-Z0-9-]+(?:\/revoke)?)?$/.test(suffix)||/^\/deals\/[a-zA-Z0-9-]+\/purchase$/.test(suffix)||/^\/images\/[a-zA-Z0-9-]+$/.test(suffix)||/^\/documents(?:\/[a-zA-Z0-9-]+)?$/.test(suffix)))return reply(404,"Unavailable");
  let session=sessions.get(identity.subject);
  if(!session||session.expires<Date.now()){
   const body=JSON.stringify({subject:identity.subject,email:identity.email});
   const r=await fetcher(gateway+"/v1/bridge/customer-session",{method:"POST",headers:bridgeProof(secret,body),body,redirect:"error"});
   if(!r.ok)return reply(503,"Marketplace connection unavailable");
   const x=await r.json();session={token:x.session_token,expires:Date.now()+Math.min(x.expires_in,3600)*1000-5000};sessions.set(identity.subject,session);
  }
  const query=new URL(request.url).search;
  const body=request.method==="GET"?undefined:await request.arrayBuffer();
  if(body&&body.byteLength>5500000)return reply(413,"Upload too large");
  const cookieName=gateway.startsWith("https://")?"__Host-autopass-session":"autopass_session";
  const r=await fetcher(gateway+"/v1"+suffix+query,{method:request.method,headers:{Cookie:cookieName+"="+session.token,Origin:new URL(gateway).origin,...(request.headers.has("content-type")?{"Content-Type":request.headers.get("content-type")}:{})},body,redirect:"error"});
  if(r.status===401)sessions.delete(identity.subject);
  let responseBody=r.body;
  if(suffix==="/marketplace"&&r.ok){
   const data=await r.json();
   data.vehicles=data.vehicles.map(v=>({...v,photos:v.photos.map(p=>p.startsWith("/v1/images/")?"/api/vehicle-marketplace"+p.slice(3):p)}));
   responseBody=JSON.stringify(data);
  }
  return new Response(responseBody,{status:r.status,headers:{"Content-Type":r.headers.get("content-type")??"application/json","Cache-Control":"no-store",...(r.headers.has("content-disposition")?{"Content-Disposition":r.headers.get("content-disposition")}:{})}});
 };
}

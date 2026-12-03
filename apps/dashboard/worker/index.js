import home from "./homepage.js";
const upstream="https://stoik-dealer-marketplace.moses94.chatgpt.site/api/marketplace-connect";
const json=(error,status)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname!=="/api/lumio-marketplace"){
  if(url.pathname==="/")return new Response(home,{headers:{"Content-Type":"text/html; charset=utf-8"}});
  return env.ASSETS?env.ASSETS.fetch(req):new Response("Not found",{status:404});
 }
 const email=req.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
 if(!email||!req.headers.get("oai-authenticated-user-id"))return json("Sign in to view your marketplace.",401);
 if(!["GET","POST"].includes(req.method))return json("Method unavailable.",405);
 let raw="";
 if(req.method==="POST"){
  if(req.headers.get("origin")!==url.origin||!req.headers.get("content-type")?.startsWith("application/json"))return json("Invalid request.",403);
  raw=await req.text();
  if(raw.length>6000)return json("Request too large.",413);
  let data;
  try{data=JSON.parse(raw)}catch{return json("Invalid request.",400)}
  if(!["request","enquire","reply","accept"].includes(data?.action)||data?.desk===true)return json("Action unavailable.",403);
 }
 if(!env.LUMIO_MARKETPLACE_SECRET||!env.AUTOPASS_SERVICE_TOKEN)return json("Marketplace temporarily unavailable.",503);
 const enc=new TextEncoder(),time=String(Date.now());
 const key=await crypto.subtle.importKey("raw",enc.encode(env.LUMIO_MARKETPLACE_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const sig=Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(JSON.stringify([req.method,time,email,raw])))),b=>b.toString(16).padStart(2,"0")).join("");
 try{
  const r=await fetch(upstream,{method:req.method,redirect:"manual",headers:{"OAI-Sites-Authorization":"Bearer "+env.AUTOPASS_SERVICE_TOKEN,"Content-Type":"application/json","x-lumio-email":email,"x-lumio-time":time,"x-lumio-signature":sig},body:req.method==="POST"?raw:undefined});
  if(r.status>=500||r.status===401||r.status===403||!r.headers.get("content-type")?.includes("application/json"))return json("Marketplace temporarily unavailable.",502);
  return new Response(r.body,{status:r.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 }catch{return json("Marketplace temporarily unavailable.",502)}
}};

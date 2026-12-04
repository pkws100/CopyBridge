import http from "node:http";
import {readFile} from "node:fs/promises";
import {randomBytes,createHash} from "node:crypto";
import {createClient} from "@redis/client";

// Separate test DB. The public image never includes this entry point.
const url = new URL(process.env.REDIS_URL || "redis://127.0.0.1:16379");
url.pathname="/15";
const redis=createClient({url:url.href,disableOfflineQueue:true});
redis.on("error",()=>{});
await redis.connect();
const read = path => readFile(new URL(path,import.meta.url),"utf8");
const script="local function base()\n"+await read("../../src/session.lua")+"\nend\n"+await read("relay.lua");
const staticFiles = new Map(await Promise.all(["peer.html","peer.js","profile.js","vector.json"].map(async f=>["/"+f,await read(f)])));
const hash = token => createHash("sha256").update(token).digest("hex");
const port=8081;
const pilot=process.env.CB_DEVICE_PILOT==="1";
const origin=pilot?process.env.CB_DEVICE_ORIGIN:"http://127.0.0.1:8081";
const handler=async(req,res)=>{
  const reply=(status,data={})=>{res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(data));};
  try {
    if(req.method==="GET" && staticFiles.has(req.url)) {
      res.writeHead(200,{"Content-Type":req.url.endsWith(".js")?"text/javascript":req.url.endsWith(".json")?"application/json":"text/html","Cache-Control":"no-store"});
      return res.end(staticFiles.get(req.url));
    }
    if(req.method!=="POST" || req.headers.origin!==origin) return reply(403);
    const op=req.url.slice(1);
    if(!["create","join","keys","approve","peerProof","send","read","end"].includes(op)) return reply(404);
    const chunks=[]; let n=0;
    for await(const chunk of req){n+=chunk.length;if(n>525000)return reply(413);chunks.push(chunk);}
    const d=JSON.parse(Buffer.concat(chunks));
    const admission=op==="create"||op==="join";
    let token=admission?randomBytes(32).toString("base64url"):/^Bearer ([\w-]{43})$/.exec(req.headers.authorization||"")?.[1];
    if(!token)return reply(401);
    const id=op==="create"?randomBytes(16).toString("hex"):d.id||"";
    const code=op==="create"?Array.from(randomBytes(8),x=>"0123456789ABCDEFGHJKMNPQRSTVWXYZ"[x&31]).join(""):d.code||"";
    if(op==="join"?!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(code):!/^[0-9a-f]{32}$/.test(id))return reply(400);
    const value=d.value||"";
    if(admission&&!/^04[0-9a-f]{128}$/.test(value))return reply(400);
    if(op==="approve"&&!/^[0-9a-f]{64}$/.test(value))return reply(400);
    if(op==="send"&&(!/^(?:[0-9a-f]{2})+$/.test(value)||value.length<32||value.length>2*(262144+16)))return reply(413);
    if(["send","read"].includes(op)&&!(Number.isInteger(d.seq)&&d.seq>0&&d.seq<=20))return reply(400);
    const [status,first,second]=await redis.eval(script,{keys:[],arguments:[op,id,code,hash(token),"dev-loopback",value,String(d.seq||0)]});
    if(status>=400)return reply(status);
    if(admission)return reply(status,{id:first,deadline:Number(second),token,...(op==="create"?{code}:{})});
    if(op==="keys")return reply(status,{host:first,guest:second});
    reply(status,{value:first||""});
  } catch {reply(400);}
};
if(pilot){
  const {protectedServer}=await import("../device-pilot/https.js");
  protectedServer("/pilot-identity",origin,handler).listen(8443,"0.0.0.0");
  setTimeout(()=>process.exit(0),20*60*1000);
}else{
  http.createServer(handler).listen(port,process.env.CB_TEST_CONTAINER==="1"?"0.0.0.0":"127.0.0.1");
}

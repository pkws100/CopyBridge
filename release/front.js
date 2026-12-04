import http from "node:http";
import {protectedServer} from "./https.js";
const origin="https://cc.pow24.org";
const server=protectedServer("/identity",origin,(req,res)=>{
  const headers={host:"cc.pow24.org"};
  for(const key of ["origin","authorization","content-type"]) {
    if(req.headers[key] !== undefined) headers[key]=req.headers[key];
  }
  const upstream=http.request({socketPath:"/socket/app.sock",path:req.url,method:req.method,headers},reply=>{
    res.writeHead(reply.statusCode,reply.headers);
    reply.pipe(res);
    reply.on("error",()=>res.destroy());
  });
  upstream.setTimeout(10000,()=>upstream.destroy());
  upstream.on("error",()=>{ if(!res.headersSent) res.writeHead(503); res.end(); });
  req.on("aborted",()=>upstream.destroy());
  req.pipe(upstream);
});
server.requestTimeout=10000;
server.listen(8443);
setTimeout(()=>process.exit(0),1200000).unref();

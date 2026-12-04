// Test-only HTTPS listener. All identity files must be supplied out of band.
import https from "node:https";
import {X509Certificate} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";

export function protectedServer(directory, origin, handler){
  const target=new URL(origin);
  if(target.protocol!=="https:" || target.origin!==origin)throw Error("Invalid pilot origin");
  const file=name=>readFileSync(join(directory,name));
  const pins=new Set(["phone.pem","laptop.pem"].map(name=>new X509Certificate(file(name)).fingerprint256));
  if(pins.size!==2)throw Error("Two distinct client identities required");
  return https.createServer({
    cert:file("server.pem"), key:file("server.key"), ca:file("clients-ca.pem"),
    minVersion:"TLSv1.3", requestCert:true, rejectUnauthorized:true
  },(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Permissions-Policy","camera=(),microphone=(),clipboard-read=(),clipboard-write=(self)");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    if(req.headers.host!==target.host || !req.socket.authorized || !pins.has(req.socket.getPeerCertificate().fingerprint256)){
      res.writeHead(403);res.end();return;
    }
    handler(req,res);
  });
}

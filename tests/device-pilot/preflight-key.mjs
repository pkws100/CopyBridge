import fs from "node:fs";
import {X509Certificate,createPrivateKey,createPublicKey} from "node:crypto";
import assert from "node:assert/strict";
assert(process.getuid()>0);
const path=(process.argv[2] || "/identity")+"/";
const names=["clients-ca.pem","laptop.pem","phone.pem","server.key","server.pem"];
assert.deepEqual(fs.readdirSync(path).sort(),names);
for(const n of names) assert(fs.lstatSync(path+n).isFile());
assert.equal(fs.statSync(path+"server.key").mode & 0o077,0);
const cert=n=>new X509Certificate(fs.readFileSync(path+n+".pem"));
const ca=cert("clients-ca"),server=cert("server");
assert(ca.ca && server.checkIP(process.env.PILOT_BIND_IP));
assert(server.publicKey.equals(createPublicKey(createPrivateKey(fs.readFileSync(path+"server.key")))));
const ids=[server,cert("phone"),cert("laptop")];
assert.equal(new Set(ids.map(c=>c.fingerprint256)).size,3);
for(const [i,c] of ids.entries()){
 assert(c.verify(ca.publicKey) && Date.parse(c.validFrom)<=Date.now() && Date.now()<Date.parse(c.validTo));
 assert(c.keyUsage.includes(i===0?"1.3.6.1.5.5.7.3.1":"1.3.6.1.5.5.7.3.2"));
}
console.log("PASS: non-root identity mount, server key, SAN, EKUs and distinct pins");

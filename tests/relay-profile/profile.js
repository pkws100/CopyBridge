// Experimental manual profile; loaded only by the test fixture.
const utf8 = new TextEncoder();
const scheme = "CopyBridge/dev-manual-v1";
const suite = "P256/HKDF-SHA256/HMAC-SHA256/AES256GCM";
export const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join("");
export function bytes(s) {
  if (typeof s !== "string" || !/^(?:[0-9a-f]{2})+$/.test(s)) throw Error("encoding");
  return Uint8Array.from(s.match(/../g), pair => parseInt(pair,16));
}
function pack(...values) {
  const fields = values.map(v => utf8.encode(v));
  const out = new Uint8Array(fields.reduce((n,f) => n+4+f.length, 0));
  let pos = 0;
  for (const f of fields) {
    new DataView(out.buffer).setUint32(pos, f.length);
    out.set(f,pos+4);
    pos += 4+f.length;
  }
  return out;
}
const dh = {name:"ECDH",namedCurve:"P-256"};
export const keyPair = () => crypto.subtle.generateKey(dh,false,["deriveBits"]);
export const publicHex = async key => hex(await crypto.subtle.exportKey("raw",key));
export async function context(id,host,guest,role,privateKey) {
  if (!/^[0-9a-f]{32}$/.test(id) || ![host,guest].every(k=>/^04[0-9a-f]{128}$/.test(k)) ||
      host===guest || !["host","guest"].includes(role)) throw Error("transcript");
  const other = role==="host"?"guest":"host";
  const transcript = pack(scheme,"manual",suite,id,"host",host,"guest",guest);
  const digest = await crypto.subtle.digest("SHA-256",transcript);
  const fingerprint = hex(digest);
  const peer = await crypto.subtle.importKey("raw",bytes(role==="host"?guest:host),dh,false,[]);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:peer},privateKey,256));
  const root = await crypto.subtle.importKey("raw",shared,"HKDF",false,["deriveKey"]);
  shared.fill(0);
  function derive(purpose, sender, params, usages) {
    return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:digest,info:pack(scheme,purpose,sender)},root,params,false,usages);
  }
  const hmac={name:"HMAC",hash:"SHA-256",length:256};
  const aes={name:"AES-GCM",length:256};
  const [sign, verify, encrypt, decrypt] = await Promise.all([
    derive("approval",role,hmac,["sign"]),derive("approval",other,hmac,["verify"]),
    derive("traffic",role,aes,["encrypt"]),derive("traffic",other,aes,["decrypt"])
  ]);
  const approval = sender => pack(scheme,"user-approved",sender,fingerprint);
  function envelope(sender,seq) {
    if (!Number.isInteger(seq) || seq<1 || seq>20) throw Error("sequence");
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8,seq);
    return {name:"AES-GCM",iv,tagLength:128,additionalData:pack(scheme,"text",id,fingerprint,sender,String(seq))};
  }
  return {
    fingerprint,
    approve: async () => hex(await crypto.subtle.sign("HMAC",sign,approval(role))),
    verify: proof => crypto.subtle.verify("HMAC",verify,bytes(proof),approval(other)),
    seal: async (seq,text) => hex(await crypto.subtle.encrypt(envelope(role,seq),encrypt,utf8.encode(text))),
    open: async (seq,cipher) => new TextDecoder("utf-8",{fatal:true}).decode(await crypto.subtle.decrypt(envelope(other,seq),decrypt,bytes(cipher)))
  };
}

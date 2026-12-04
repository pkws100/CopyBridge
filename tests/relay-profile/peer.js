import {keyPair,publicHex,context} from "./profile.js";
const el=id=>document.getElementById(id);
const fixture={host:"DEV host\r\n  Prüftext 🌱\n",guest:"DEV guest\r\n  Prüftext 🌱\n"};
const sample={host:"Geräteprobe 🌱\nZeile 2: Grüße vom iPhone\nEnde ✓",guest:"Geräteprobe 🌱\nZeile 2: Grüße vom Laptop\nEnde ✓"};
let role, keys, room, channel, approved=false, verified=false, sent=0, received=0, timer, generation=0;
function clear(){
  generation++; clearTimeout(timer); room=keys=channel=null; approved=verified=false;
  for(const id of ["approve","send","receive","create","join","compare","refresh","end","copy"])el(id).disabled=true;
  el("draft").value=el("deadline").textContent=el("copyStatus").textContent="";
  el("fp").textContent=el("text").textContent=el("code").value=el("expected").value="";
}
async function api(op,data={}) {
  const before=generation;
  const res=await fetch("/"+op,{method:"POST",headers:{"Content-Type":"application/json",...(room?{Authorization:"Bearer "+room.token}:{})},
    body:JSON.stringify({...data,...(room?{id:room.id}:{})}),cache:"no-store"});
  if(!res.ok)throw Error("HTTP "+res.status);
  const result=await res.json();
  if(before!==generation)throw Error("Session ended");
  return result;
}
function action(name,fn){
  el(name).onclick=async()=>{
    const before=generation;
    el(name).disabled=true;
    try{await fn();}catch{if(before===generation){clear();el("state").textContent="Abgebrochen";}}
  };
}
async function enter(as){
  role=as;
  el("join").disabled=el("create").disabled=true;
  const before=generation;
  const fresh=await keyPair();
  if(before!==generation)return;
  keys=fresh;
  room=await api(as==="host"?"create":"join",{value:await publicHex(keys.publicKey),code:el("code").value});
  if(room.code)el("code").value=room.code;
  el("deadline").textContent=new Date(room.deadline*1000).toISOString();
  timer=setTimeout(()=>{clear();el("state").textContent="Abgelaufen";},Math.max(0,room.deadline*1000-Date.now()));
  el("state").textContent="Reserviert";
}
action("create",()=>enter("host"));action("join",()=>enter("guest"));
action("compare",async()=>{
  const {host,guest}=await api("keys");
  if(!guest){el("compare").disabled=false;return;}
  if((role==="host"?host:guest)!==await publicHex(keys.publicKey))throw Error();
  const derived=await context(room.id,host,guest,role,keys.privateKey);
  if(!room)return;
  channel=derived;el("fp").textContent=channel.fingerprint.match(/.{4}/g).join("-");el("approve").disabled=false;
});
action("approve",async()=>{
  if(!channel||!room)throw Error();
  if(el("expected").value.toLowerCase()!==el("fp").textContent){await api("end");throw Error();}
  await api("approve",{value:await channel.approve()});
  if(!room)return;
  approved=true;el("state").textContent="Eigene Freigabe";
});
action("refresh",async()=>{
  if(!approved){el("refresh").disabled=false;return;}
  const {value}=await api("peerProof");
  if(!value){el("refresh").disabled=false;return;}
  if(!await channel.verify(value))throw Error();
  if(!room)return;
  verified=true;el("send").disabled=el("receive").disabled=false;el("state").textContent="Beidseitig freigegeben";
});
action("send",async()=>{
  if(!approved||!verified||!room)throw Error();
  const entered=el("draft").value;
  if(entered && entered!==sample[role]){el("state").textContent="Nur den vereinbarten dreizeiligen Testtext verwenden.";el("send").disabled=false;return;}
  const seq=++sent;
  await api("send",{seq,value:await channel.seal(seq,entered || fixture[role])});
  if(room)el("send").disabled=false;
});
action("receive",async()=>{
  if(!approved||!verified||!room)throw Error();
  const seq=received+1;
  const {value}=await api("read",{seq});
  if(value){
    const text=await channel.open(seq,value);
    if(!room)return;
    const peer=role==="host"?"guest":"host";
    if(text!==fixture[peer] && text!==sample[peer])throw Error();
    received=seq;el("text").textContent=text;el("copy").disabled=false;el("copyStatus").textContent="";
  }
  if(room)el("receive").disabled=false;
});
action("end",async()=>{await api("end");clear();el("state").textContent="Beendet";});

function stillLive(){
  if(!room)return false;
  if(Date.now()>=room.deadline*1000){clear();el("state").textContent="Abgelaufen";return false;}
  return true;
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)stillLive();});
window.addEventListener("pagehide",clear);
el("copy").onclick=async event=>{
  if(!event.isTrusted || !stillLive() || !verified || !el("text").textContent)return;
  const before=generation;
  try{
    await navigator.clipboard.writeText(el("text").textContent);
    if(before===generation)el("copyStatus").textContent="Kopiert";
  }catch{
    if(before!==generation || !stillLive())return;
    const range=document.createRange();
    range.selectNodeContents(el("text"));
    const selection=window.getSelection();
    selection.removeAllRanges();selection.addRange(range);
    el("copyStatus").textContent="Text markiert. Jetzt im Systemmenü Kopieren wählen.";
  }
};

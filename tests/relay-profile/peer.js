import {keyPair,publicHex,context} from "./profile.js";
const el=id=>document.getElementById(id);
const fixture={host:"DEV host\r\n  Prüftext 🌱\n",guest:"DEV guest\r\n  Prüftext 🌱\n"};
let role, keys, room, channel, approved=false, verified=false, sent=0, received=0, timer, generation=0;
function clear(){
  generation++; clearTimeout(timer); room=keys=channel=null; approved=verified=false;
  for(const id of ["approve","send","receive","create","join","compare","refresh","end"])el(id).disabled=true;
  el("fp").textContent=el("text").textContent=el("code").value=el("expected").value="";
}
async function api(op,data={}) {
  const res=await fetch("/"+op,{method:"POST",headers:{"Content-Type":"application/json",...(room?{Authorization:"Bearer "+room.token}:{})},
    body:JSON.stringify({...data,...(room?{id:room.id}:{})}),cache:"no-store"});
  if(!res.ok)throw Error("HTTP "+res.status);
  return res.json();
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
  keys=await keyPair();
  room=await api(as==="host"?"create":"join",{value:await publicHex(keys.publicKey),code:el("code").value});
  if(room.code)el("code").value=room.code;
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
  const seq=++sent;
  await api("send",{seq,value:await channel.seal(seq,fixture[role])});
  if(room)el("send").disabled=false;
});
action("receive",async()=>{
  if(!approved||!verified||!room)throw Error();
  const seq=received+1;
  const {value}=await api("read",{seq});
  if(value){
    const text=await channel.open(seq,value);
    if(!room)return;
    if(text!==fixture[role==="host"?"guest":"host"])throw Error();
    received=seq;el("text").textContent=text;
  }
  if(room)el("receive").disabled=false;
});
action("end",async()=>{await api("end");clear();el("state").textContent="Beendet";});

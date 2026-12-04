"""Browser KAT and manual Relay-profile test. Start relay.js against isolated Redis first."""
import json
import os
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright, expect

BASE="http://127.0.0.1:8081"
vector=json.loads(Path(__file__).with_name("vector.json").read_text())

def call(op,room,data=None):
    req=Request(BASE+"/"+op, data=json.dumps(dict(id=room["id"],**(data or {}))).encode(),
                headers={"Origin":BASE,"Content-Type":"application/json","Authorization":"Bearer "+room["token"]})
    try:
        with urlopen(req) as res:
            return res.status,json.load(res)
    except HTTPError as e:
        return e.code,{}

def browser_kat(page):
    assert page.evaluate("""async v => {
      const m=await import('/profile.js');
      const b64=raw=>btoa(String.fromCharCode(...raw)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
      const contexts={};
      for(const [index,role] of ['host','guest'].entries()){
        const point=m.bytes(v[role]), scalar=new Uint8Array(32);scalar[31]=index+1;
        const key=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:b64(point.slice(1,33)),y:b64(point.slice(33)),d:b64(scalar)},
          {name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
        const c=await m.context(v.id,v.host,v.guest,role,key);
        const entry=v.messages[role];
        if(c.fingerprint!==v.fingerprint || await c.approve()!==entry.proof || await c.seal(1,entry.text)!==entry.cipher)return false;
        contexts[role]=c;
      }
      for(const role of ['host','guest']){
        const peer=role==='host'?'guest':'host';
        const c=contexts[role],e=v.messages[peer];
        if(!await c.verify(e.proof)||await c.verify(v.messages[role].proof)||await c.open(1,e.cipher)!==e.text)return false;
        try{await c.open(2,e.cipher);return false;}catch{}
      }
      return true;
    }""",vector)

def enter(browser,pages=None):
    pages=pages or [browser.new_context().new_page() for _ in range(2)]
    for p in pages:p.goto(BASE+"/peer.html")
    a,b=pages
    with a.expect_response(BASE+"/create") as response:a.locator("#create").click()
    host=response.value.json()
    b.locator("#code").fill(host["code"])
    with b.expect_response(BASE+"/join") as response:b.locator("#join").click()
    guest=response.value.json()
    for p in pages:
        p.locator("#compare").click()
        expect(p.locator("#approve")).to_be_enabled()
    values=[p.locator("#fp").inner_text() for p in pages]
    assert values[0]==values[1] and len(values[0].split("-"))==16
    return a,b,host,guest,values

if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        kat=browser.new_page();kat.goto(BASE+"/peer.html");browser_kat(kat);kat.close()
        print("PASS Chromium matches both Python KAT directions and rejects role/sequence mismatch",flush=True)
        a,b,h,g,fp=enter(browser)
        a.locator("#expected").fill(fp[1]);a.locator("#approve").click()
        expect(a.locator("#state")).to_have_text("Eigene Freigabe")
        a.locator("#refresh").click()
        expect(a.locator("#send")).to_be_disabled()
        assert call("send",h,{"seq":1,"value":"00"*16})[0]==403
        different = fp[0][:-1] + ("0" if fp[0][-1] != "0" else "1")
        b.locator("#expected").fill(different);b.locator("#approve").click()
        expect(b.locator("#state")).to_have_text("Abgebrochen")
        assert call("keys",h)[0]==401
        a.context.close();b.context.close()
        print("PASS one-sided approval blocks relay and UI; fingerprint mismatch revokes room",flush=True)
        a,b,h,g,fp=enter(browser)
        a.locator("#expected").fill(fp[1]);a.locator("#approve").click()
        expect(a.locator("#state")).to_have_text("Eigene Freigabe")
        reflected = call("peerProof",g)[1]["value"]
        assert call("approve",g,{"value":reflected})[0]==200
        a.locator("#refresh").click();expect(a.locator("#state")).to_have_text("Abgebrochen")
        expect(a.locator("#send")).to_be_disabled()
        assert call("end",g)[0]==200
        a.context.close();b.context.close()
        print("PASS reflected approval stored by relay is rejected by endpoint",flush=True)
        a,b,h,g,fp=enter(browser)
        for p,remote in [(a,fp[1]),(b,fp[0])]:
            p.locator("#expected").fill(remote);p.locator("#approve").click()
            expect(p.locator("#state")).to_have_text("Eigene Freigabe")
        for p in (a,b):
            p.locator("#refresh").click();expect(p.locator("#send")).to_be_enabled()
        for sender,receiver,role,auth in [(a,b,"host",g),(b,a,"guest",h)]:
            with sender.expect_request(BASE+"/send") as request:sender.locator("#send").click()
            sent=request.value.post_data_json
            expected=vector["messages"][role]["text"]
            assert set(sent)=={"id","seq","value"} and len(bytes.fromhex(sent["value"]))==len(expected.encode())+16
            assert call("read",auth,{"seq":1})[1]["value"]==sent["value"]
            receiver.locator("#receive").click()
            receiver.wait_for_function("text => document.querySelector('#text').textContent === text",arg=expected)
        assert call("send",h,{"seq":1,"value":"11"*16})[0]==409
        assert call("send",h,{"seq":2,"value":"11"*(262144+17)})[0]==413
        for seq in range(2,20):
            assert call("send",h,{"seq":seq,"value":"11"*16})[0]==200
        assert call("send",h,{"seq":20,"value":"11"*16})[0]==429
        b.locator("#end").click();expect(b.locator("#state")).to_have_text("Beendet")
        assert all(call("read",x,{"seq":1})[0]==401 for x in (h,g))
        print("PASS fresh ECDH, manual comparison, dual HMAC, byte-exact bidirectional Redis relay, limits and revocation",flush=True)
        browser.close()

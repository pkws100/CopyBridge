"""Full-lifetime test with stored messages, plus UI reload and clipboard checks."""
import os
import time
from playwright.sync_api import sync_playwright, expect
from check import BASE, call, enter

sample = "Geräteprobe 🌱\nZeile 2: Grüße vom iPhone\nEnde ✓"
edited = sample.replace("iPhone","Laptop")

def pair(browser,pages=None):
    a,b,h,g,fp=enter(browser,pages)
    for p,remote in [(a,fp[1]),(b,fp[0])]:
        p.locator("#expected").fill(remote)
        p.locator("#approve").click()
        expect(p.locator("#state")).to_have_text("Eigene Freigabe")
    for p in (a,b):
        p.locator("#refresh").click()
        expect(p.locator("#send")).to_be_enabled()
    return a,b,h,g

def transfer(sender,receiver,text):
    sender.locator("#draft").fill(text)
    with sender.expect_response(BASE+"/send") as result:
        sender.locator("#send").click()
    assert result.value.status==200
    wire=result.value.request.post_data_json
    receiver.locator("#receive").click()
    receiver.wait_for_function("s => document.querySelector('#text').textContent===s",arg=text)
    return wire

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    start=time.time()
    a,b,h,g=pair(browser)
    deadline=h["deadline"]
    assert deadline==g["deadline"] and 595 <= deadline-start <= 605
    keys=call("keys",h)[1]
    outward=transfer(a,b,sample)
    b.context.grant_permissions(["clipboard-read","clipboard-write"],origin=BASE)
    # Seed only the isolated browser's clipboard, then repeat reception checks around a click.
    b.evaluate("() => navigator.clipboard.writeText('DEV marker')")
    b.evaluate("() => document.querySelector('#copy').click()")
    assert b.evaluate("() => navigator.clipboard.readText()")=="DEV marker"
    b.locator("#copy").click()
    expect(b.locator("#copyStatus")).to_have_text("Kopiert")
    assert b.evaluate("() => navigator.clipboard.readText()")==sample
    back=transfer(b,a,edited)
    a.evaluate("""() => Object.defineProperty(navigator,'clipboard',{value:{
       writeText:async()=>{throw new DOMException('denied','NotAllowedError')}
    }})""")
    a.locator("#copy").click()
    expect(a.locator("#copyStatus")).to_contain_text("Text markiert")
    assert a.evaluate("() => getSelection().toString()")==edited
    for p in (a,b):
        p.reload()
        expect(p.locator("#send")).to_be_disabled()
        expect(p.locator("#text")).to_be_empty()
        assert p.evaluate("() => localStorage.length+sessionStorage.length")==0
    a,b,h2,g2=pair(browser,[a,b])
    new_keys=call("keys",h2)[1]
    assert h2["id"]!=h["id"] and all(new_keys[r]!=keys[r] for r in ("host","guest"))
    second=transfer(a,b,sample)
    assert outward["seq"]==second["seq"]==1 and outward["value"]!=second["value"]
    assert call("send",h,{"seq":1,"value":outward["value"]})[0]==409
    assert call("end",g2)[0]==200
    browser.close()
print("PASS clipboard write only on click, denied-write selection, reload with fresh keys and sequence context",flush=True)
while time.time() < deadline-1:
    for auth,cipher in [(h,back),(g,outward)]:
        status,data=call("read",auth,{"seq":1})
        assert status==200 and data["value"]==cipher["value"]
    time.sleep(max(0,min(12,deadline-1-time.time())))
time.sleep(max(0,deadline+.2-time.time()))
for auth in (h,g):
    for op,data in [("keys",{}),("read",{"seq":1}),("send",{"seq":2,"value":"00"*16})]:
        assert call(op,auth,data)[0]==401
print("PASS stored bidirectional ciphertext available under polling until original 600-second deadline; both tokens rejected after expiry",flush=True)

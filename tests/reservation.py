import os
from api import api, origin, base
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    a, b = [browser.new_context().new_page() for _ in range(2)]
    for page in (a,b):
        page.goto(origin)
    with a.expect_response(base) as response:
        a.get_by_role('button',name='Neue Session').click()
    host = response.value.json()
    assert b.get_by_role('button',name='Session beitreten').count() == 0
    status = b.evaluate("""async code => (await fetch('/api/v1/sessions/join', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({code})
    })).status""", host['code'])
    assert status == 403
    path = '/' + host['id']
    assert api(path+'/state',token=host['token'])[1]['state'] == 'WAITING'
    assert api(path+'/messages','POST',{'text':'synthetic'},host['token'])[0] == 403
    a.get_by_role('button',name='Session beenden').click()
    a.get_by_text('Session beendet oder abgelaufen.').wait_for()
    assert api(path+'/state',token=host['token'])[0] == 401
    browser.close()
print('PASS: code-only admission disabled in browser and API, send blocked, session ended')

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
    b.get_by_label('Beitrittscode').fill(host['code'])
    with b.expect_response(base+'/join') as response:
        b.get_by_role('button',name='Session beitreten').click()
    guest = response.value.json()
    path = '/' + guest['id']
    for page in (a,b):
        page.get_by_text('Zweites Gerät reserviert.').wait_for()
    assert api('/join','POST',{'code':host['code']})[0] == 409
    assert api(path+'/state',token='Z' * 43)[0] == 401
    for participant in (host,guest):
        assert api(path+'/messages','POST',{'text':'synthetic'},participant['token'])[0] == 403
    b.get_by_role('button',name='Session beenden').click()
    for page in (a,b):
        page.get_by_text('Session beendet oder abgelaufen.').wait_for()
    assert api(path+'/state',token=host['token'])[0] == 401
    browser.close()
print('PASS: two Chromium contexts, admission, isolation, blocked send, guest termination',flush=True)

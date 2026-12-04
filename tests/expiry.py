from api import api
import time

start = time.time()
status, expiry = api(method='POST', payload={})
assert status == 201 and 599 <= expiry['deadline'] - int(start) <= 601
path = '/' + expiry['id'] + '/state'
while time.time() < expiry['deadline'] - 2:
    status, state = api(path, token=expiry['token'])
    assert status == 200 and state['deadline'] == expiry['deadline']
    time.sleep(min(15, max(0, expiry['deadline'] - 2 - time.time())))
time.sleep(max(0,expiry['deadline']+1-time.time()))
assert api(path,token=expiry['token'])[0] == 401
print('PASS: absolute 600-second expiry with polling',flush=True)

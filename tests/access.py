"""Admission, separation and revocation checks against a fresh test instance."""
from concurrent.futures import ThreadPoolExecutor

from api import api

def create():
    status, session = api(method='POST', payload={})
    assert status == 201
    return session

host = create()
other = create()
path = '/' + host['id']
with ThreadPoolExecutor(max_workers=2) as pool:
    results = list(pool.map(lambda _: api('/join', 'POST', {'code':host['code']}), range(2)))
assert sorted(status for status, _ in results) == [200, 409]
guest = next(result for status, result in results if status == 200)
for suffix, method in [('/state','GET'),('/messages','GET'),('/handshake','POST'),('','DELETE')]:
    assert api(path+suffix, method, token=other['token'])[0] == 401
assert api(path+'/state',token=guest['token'])[1]['state'] == 'PENDING'
assert api(path,'DELETE',token=host['token'])[0] == 200
for token in (host['token'],guest['token']):
    assert api(path+'/state',token=token)[0] == 401
assert api('/join','POST',{'code':host['code']})[0] == 409
assert api('/'+other['id']+'/state',token=other['token'])[1]['state'] == 'WAITING'
assert api('/'+other['id'],'DELETE',token=other['token'])[0] == 200
print('PASS: concurrent joins, cross-session separation, host revocation and code removal')

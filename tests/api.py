"""Run against a fresh local instance. Playwright, Chromium and Python 3 required."""
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen


origin = 'http://localhost:8080'
base = origin + '/api/v1/sessions'

def api(path='', method='GET', payload=None, token=None):
    headers = {'Origin': origin, 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    try:
        data = None if payload is None else json.dumps(payload).encode()
        with urlopen(Request(base + path, data=data, headers=headers, method=method)) as r:
            return r.status, json.load(r)
    except HTTPError as e:
        return e.code, {}


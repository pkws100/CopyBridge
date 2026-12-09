"""HTTP file acceptance using only synthetic data and a loopback TLS/Redis stack."""

import hashlib
import hmac
from http.client import HTTPException, HTTPSConnection
import json
from pathlib import Path
import secrets
import subprocess
import sys
import time
import traceback
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from protected_acceptance import API, ORIGIN, TLS, api, redis

sys.path.insert(0, str(Path(__file__).with_name("protected-profile")))
from reference import SUITE, VERSION, derive, frame


MAX_FILE = 5_000_000
QUICK_LIMIT = MAX_FILE + 1024 + 4
PROTECTED_LIMIT = QUICK_LIMIT + 16
BINARY = "application/octet-stream"
BUDGET_KEY = "active:files"
READ_BUDGET_KEY = "limit:file-download"
FILE_PROTOCOL = "CopyBridge/protected-file-v1"

RELAY_INSPECTION = """
local record, field, expected = ARGV[1], ARGV[2], ARGV[3]
local cipher = redis.call('HGET', record, field)
if not cipher or redis.sha1hex(cipher) ~= expected then return -1 end
local function exposes(value)
  for i = 4,#ARGV do
    if string.find(value, ARGV[i], 1, true) then return true end
  end
  return false
end
for _, key in ipairs(redis.call('KEYS', '*')) do
  if exposes(key) then return 1 end
  local kind = redis.call('TYPE', key).ok
  if kind == 'hash' or kind == 'zset' then
    local entries = kind == 'hash' and redis.call('HGETALL', key) or redis.call('ZRANGE', key, 0, -1, 'WITHSCORES')
    for _, value in ipairs(entries) do
      if exposes(value) then return 1 end
    end
  elseif kind == 'string' then
    if exposes(redis.call('GET', key)) then return 1 end
  else
    return -1
  end
end
return 0
"""


def binary_request(method, path, token, body=None, **extra_headers):
    headers = {"Authorization": "Bearer " + token, "Origin": ORIGIN, **extra_headers}
    if body is not None:
        headers.setdefault("Content-Type", BINARY)
    request = Request(ORIGIN + API + path, method=method, headers=headers, data=body)
    try:
        with urlopen(request, context=TLS, timeout=8) as response:
            assert response.headers["Cache-Control"] == "no-store"
            assert response.headers.get("Set-Cookie") is None
            return response.status, response.read(), response.headers
    except HTTPError as error:
        return error.code, b"", error.headers


def packet(data, name="acceptance.bin", size=None, full_header=False):
    metadata = {"name": name, "type": BINARY, "size": len(data) if size is None else size}

    def encode():
        return json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode()

    if full_header:
        metadata["name"] += "a" * (1024 - len(encode()))
    header = encode()
    if full_header:
        assert len(header) == 1024
    return len(header).to_bytes(4, "big") + header + data


def quick_room():
    created, host = api("POST", "", {})
    assert created == 201
    joined, guest = api("POST", "/join", {"code": host["code"]})
    assert joined == 200 and guest["id"] == host["id"]
    return "/" + host["id"], host["token"], guest["token"]


def capable(path, *tokens):
    for token in tokens:
        assert api("POST", path + "/files/capability", {}, token)[0] == 200


def reserve(path, token, size):
    status, permit = api("POST", path + "/files", {"size": size}, token)
    assert status == 201 and permit["size"] == size
    return permit


def completed(path, token):
    status, state = api("GET", path + "/files", token=token)
    assert status == 200
    return state


def send_file(path, token, wire):
    permit = reserve(path, token, len(wire))
    assert binary_request("PUT", path + "/files/" + permit["id"], token, wire)[0] == 201
    return permit


def file_get(path, token, permit, expected):
    status, data, headers = binary_request("GET", path + "/files/" + permit["id"], token)
    assert status == 200 and data == expected
    assert headers["Content-Type"] == BINARY and int(headers["Content-Length"]) == len(expected)
    assert headers["Content-Disposition"] == 'attachment; filename="copybridge-file"'
    assert headers["X-Content-Type-Options"] == "nosniff"


def verify_read_limit(room, recipient, permit, wire):
    # Keep these reads within one Redis UTC minute, including on slower CI workers.
    now = int(redis("TIME").splitlines()[0])
    boundary = (now // 60 + 1) * 60
    if boundary - now <= 10:
        time.sleep(max(0, boundary - time.time() + 0.25))
    for _ in range((16 * 1024 * 1024) // len(wire)):
        file_get(room, recipient, permit, wire)
    assert binary_request("GET", room + "/files/" + permit["id"], recipient)[0] == 429


def verify_aggregate_read_limit(resource, recipient, wire_size):
    previous = redis("GET", READ_BUDGET_KEY)
    expiry = int(redis("EXPIRETIME", READ_BUDGET_KEY))
    # Seed this disposable aggregate counter instead of downloading 192 MiB in CI.
    try:
        assert redis("SET", READ_BUDGET_KEY, str(192 * 1024 * 1024 - wire_size + 1), "EX", "10") == "OK"
        assert binary_request("GET", resource, recipient)[0] == 429
    finally:
        if previous and expiry > int(redis("TIME").splitlines()[0]):
            redis("SET", READ_BUDGET_KEY, previous, "EXAT", str(expiry))
        else:
            redis("DEL", READ_BUDGET_KEY)


def assert_room_deleted(path, token, permits):
    room_id = path.removeprefix("/")
    assert redis("EXISTS", "session:" + room_id) == "0"
    assert redis("HEXISTS", "active:sessions", room_id) == "0"
    for permit in permits:
        assert redis("HEXISTS", BUDGET_KEY, room_id + ":" + permit["id"]) == "0"
        assert binary_request("GET", path + "/files/" + permit["id"], token)[0] == 401


def verify_quick():
    room, host, guest = quick_room()
    files = room + "/files"
    assert api("GET", room + "/state", token=host)[1]["fileTransfer"] is True
    # Simulate Redis dropping its script cache while the app still has active sessions.
    assert redis("SCRIPT", "FLUSH") == "OK"
    assert api("POST", room + "/send", {"index": 1, "text": "ordinary quick text"}, host)[0] == 200
    assert api("GET", room + "/next/1", token=guest) == (200, {"text": "ordinary quick text"})
    assert completed(room, host) == {
        "ready": False, "role": "host", "busy": False, "files": [], "remaining": 2,
    }
    capable(room, host)
    assert not completed(room, guest)["ready"]
    assert api("POST", files, {"size": 20}, host)[0] == 409
    capable(room, guest)
    assert completed(room, guest)["ready"]
    assert api("POST", files, {"size": QUICK_LIMIT + 1}, host)[0] == 413
    assert api("GET", files)[0] == 401
    wrong_origin, _, _ = binary_request("POST", files + "/capability", guest, Origin="https://elsewhere.invalid")
    assert wrong_origin == 403

    small = packet(b"\x00\xff\x00\xf0")
    too_long = packet(bytes(MAX_FILE + 1))
    for declared, body, expected in (
        (len(small), b"\0\0\0\0" + small[4:], 400),
        (len(small) - 1, small, 413),
        (len(too_long), too_long, 400),
    ):
        permit = reserve(room, host, declared)
        path = files + "/" + permit["id"]
        assert binary_request("PUT", path, host, body)[0] == expected
        assert binary_request("GET", path, guest)[0] == 404
        assert completed(room, guest)["files"] == []
        assert not completed(room, host)["busy"]

    maximum = packet(bytes(range(256)) * (MAX_FILE // 256) + bytes(MAX_FILE % 256), full_header=True)
    assert len(maximum) == QUICK_LIMIT
    first = send_file(room, host, maximum)
    first_path = files + "/" + first["id"]
    for method, token in (("GET", guest), ("HEAD", guest), ("DELETE", host)):
        assert binary_request(method, first_path, token, b"unexpected")[0] == 400
    verify_read_limit(room, guest, first, maximum)
    assert api("POST", room + "/send", {"index": 2, "text": "ordinary text after the read limit"}, host)[0] == 200
    assert api("GET", room + "/next/2", token=guest) == (200, {"text": "ordinary text after the read limit"})
    assert completed(room, host)["files"][0]["id"] == first["id"]
    assert binary_request("GET", first_path, host)[0] == 404
    assert api("DELETE", first_path, token=host)[0] == 409

    invited, invitation = api("POST", room + "/invite", token=host)
    assert invited == 201
    joined, third = api("POST", "/join", {"code": invitation["code"]})
    assert joined == 200
    third_token = third["token"]
    assert not completed(room, host)["ready"]
    assert api("POST", files, {"size": len(small)}, guest)[0] == 409
    capable(room, third_token)
    assert completed(room, third_token)["files"] == []
    assert binary_request("GET", files + "/" + first["id"], third_token)[0] == 404
    second = send_file(room, guest, small)
    assert [item["id"] for item in completed(room, host)["files"]] == [first["id"], second["id"]]
    assert [item["id"] for item in completed(room, third_token)["files"]] == [second["id"]]
    file_get(room, third_token, second, small)
    assert api("POST", files, {"size": len(small)}, third_token)[0] == 409
    assert api("DELETE", room, token=third_token)[0] == 200
    assert_room_deleted(room, guest, [first, second])
    print("PASS quick file and read limits, invalid request bodies, mixed capabilities, group snapshot and deletion", flush=True)


def protected_room():
    private = [ec.generate_private_key(ec.SECP256R1()) for _ in range(2)]
    public = [
        key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint).hex()
        for key in private
    ]
    created, host = api("POST", "", {"publicKey": public[0]})
    assert created == 201
    joined, guest = api("POST", "/protected-join", {
        "id": host["id"], "rendezvous": host["rendezvous"], "publicKey": public[1],
    })
    assert joined == 200
    room = "/" + host["id"]
    tokens = [host["secureToken"], guest["token"]]
    assert api("POST", room + "/files/capability", {}, tokens[0])[0] == 409
    assert api("GET", room + "/files", token=host["token"])[0] == 401
    digest = hashlib.sha256(frame(VERSION, "qr", SUITE, host["id"], "host", public[0], "guest", public[1])).digest()
    secret = secrets.token_bytes(32)
    roles = ("host", "guest")
    shared = private[0].exchange(ec.ECDH(), private[1].public_key())
    assert shared == private[1].exchange(ec.ECDH(), private[0].public_key())
    for role, token in zip(roles, tokens):
        auth = hmac.digest(secret, frame(VERSION, "qr-auth", role, digest.hex()), "sha256").hex()
        assert api("POST", room + "/handshake", {"auth": auth}, token)[0] == 200
    for role, token in zip(roles, tokens):
        key = derive(shared, digest, "confirmation", role)
        confirm = hmac.digest(key, frame(VERSION, "key-confirmed", role, digest.hex()), "sha256").hex()
        assert api("POST", room + "/handshake", {"confirm": confirm}, token)[0] == 200
    assert api("GET", room + "/state", token=tokens[0])[1]["state"] == "ACTIVE"
    capable(room, *tokens)
    return room, tokens, digest, secret, shared


def verify_protected():
    room, tokens, digest, secret, shared = protected_room()
    host, guest = tokens
    files = room + "/files"
    assert api("POST", files, {"size": PROTECTED_LIMIT + 1}, host)[0] == 413
    name = "protected-filename-marker-" + secrets.token_hex(16) + ".bin"
    marker = ("protected-content-marker-" + secrets.token_hex(16)).encode()
    payload = packet(marker + bytes(MAX_FILE - len(marker)), name, full_header=True)
    permit = reserve(room, host, len(payload) + 16)
    assert permit["size"] == PROTECTED_LIMIT
    key = AESGCM(derive(shared, digest, "file-traffic", "host"))
    nonce = permit["index"].to_bytes(12, "big")
    aad = frame(FILE_PROTOCOL, "file", room[1:], digest.hex(), "host", permit["id"], str(permit["index"]))
    ciphertext = key.encrypt(nonce, payload, aad)
    resource = files + "/" + permit["id"]
    assert binary_request("PUT", resource, host, ciphertext)[0] == 201
    verify_aggregate_read_limit(resource, guest, len(ciphertext))
    file_get(room, guest, permit, ciphertext)
    assert key.decrypt(nonce, ciphertext, aad) == payload
    try:
        key.decrypt(nonce, ciphertext[:-1] + bytes([ciphertext[-1] ^ 1]), aad)
    except InvalidTag:
        pass
    else:
        raise AssertionError("Corruption accepted")
    assert redis("EVAL", RELAY_INSPECTION, "0", "session:" + room[1:], "file:data:" + permit["id"],
                 hashlib.sha1(ciphertext).hexdigest(), name, marker.decode(), secret.hex()) == "0"
    assert api("DELETE", room, token=guest)[0] == 200
    assert_room_deleted(room, host, [permit])
    print("PASS protected maximum, aggregate read limit, independent encryption, and Redis inspection", flush=True)


def verify_budget():
    rooms = []
    for _ in range((64 * 1024 * 1024) // QUICK_LIMIT):
        room, host, guest = quick_room()
        capable(room, host, guest)
        rooms.append((room, host, reserve(room, host, QUICK_LIMIT)))
    room, host, guest = quick_room()
    capable(room, host, guest)
    assert api("POST", room + "/files", {"size": QUICK_LIMIT}, host)[0] == 503
    old_room, old_host, prior = rooms.pop(0)
    assert api("DELETE", old_room + "/files/" + prior["id"], token=old_host)[0] == 200
    assert api("DELETE", old_room + "/files/" + prior["id"], token=old_host)[0] == 404
    assert_room_budget_released(old_room, prior)
    assert api("DELETE", old_room, token=old_host)[0] == 200
    rooms.append((room, host, reserve(room, host, QUICK_LIMIT)))
    for path, token, permit in rooms:
        assert api("DELETE", path, token=token)[0] == 200
        assert_room_budget_released(path, permit)

    room, host, guest = quick_room()
    capable(room, host, guest)
    for index in range(1, 33):
        permit = reserve(room, host, 100)
        assert permit["index"] == index
        assert api("DELETE", room + "/files/" + permit["id"], token=guest)[0] == 404
        assert api("DELETE", room + "/files/" + permit["id"], token=host)[0] == 200
    assert api("POST", room + "/files", {"size": 100}, host)[0] == 429
    assert reserve(room, guest, 100)["index"] == 1
    assert api("DELETE", room, token=host)[0] == 200
    print("PASS wire budget, cancellation, and directional reservation sequence", flush=True)


def assert_room_budget_released(path, permit):
    assert redis("HEXISTS", BUDGET_KEY, path[1:] + ":" + permit["id"]) == "0"


def verify_memory_headroom():
    room, host, guest = quick_room()
    capable(room, host, guest)
    held = reserve(room, host, 100)
    other, other_host, other_guest = quick_room()
    capable(other, other_host, other_guest)
    previous_limit = redis("CONFIG", "GET", "maxmemory").splitlines()[1]
    try:
        assert redis("CONFIG", "SET", "maxmemory", "4194304") == "OK"
        assert api("POST", other + "/files", {"size": QUICK_LIMIT}, other_host)[0] == 503
        assert redis("CONFIG", "SET", "maxmemory", "1") == "OK"
        assert api("DELETE", room + "/files/" + held["id"], token=host)[0] == 200
        assert api("DELETE", room, token=guest)[0] == 200
    finally:
        assert redis("CONFIG", "SET", "maxmemory", previous_limit) == "OK"
    assert_room_deleted(room, guest, [held])
    assert api("DELETE", other, token=other_guest)[0] == 200
    print("PASS memory headroom and cancellation/deletion under Redis memory pressure", flush=True)


def verify_expiry():
    room, host, guest = quick_room()
    capable(room, host, guest)
    room_key = "session:" + room[1:]
    # Shorten just the disposable fixture's existing absolute deadlines.
    deadline = int(redis("TIME").splitlines()[0]) + 6
    redis("HSET", room_key, "deadline", str(deadline))
    redis("EXPIREAT", room_key, str(deadline))
    redis("HEXPIREAT", "active:sessions", str(deadline), "FIELDS", "1", room[1:])
    wire = packet(b"temporary")
    permit = send_file(room, host, wire)
    assert permit["deadline"] == deadline
    assert redis("HEXPIRETIME", BUDGET_KEY, "FIELDS", "1", room[1:] + ":" + permit["id"]) == str(deadline)
    file_get(room, guest, permit, wire)
    expiry = int(redis("HEXPIRETIME", room_key, "FIELDS", "1", "file:read:guest"))
    assert 0 < expiry <= deadline
    time.sleep(max(0, deadline - time.time() + 0.25))
    assert_room_deleted(room, guest, [permit])
    print("PASS absolute expiry of files and quota", flush=True)


def verify_end_during_upload():
    room, host, guest = quick_room()
    capable(room, host, guest)
    wire = packet(bytes(1024 * 1024))
    permit = reserve(room, host, len(wire))
    resource = room + "/files/" + permit["id"]
    origin = urlsplit(ORIGIN)
    connection = HTTPSConnection(origin.hostname, origin.port, timeout=6, context=TLS)
    try:
        connection.putrequest("PUT", API + resource)
        connection.putheader("Origin", ORIGIN)
        connection.putheader("Authorization", "Bearer " + host)
        connection.putheader("Content-Type", BINARY)
        connection.putheader("Content-Length", str(len(wire)))
        connection.endheaders(wire[:512 * 1024])

        until = time.monotonic() + 4
        while time.monotonic() < until:
            pending = redis("HGET", "session:" + room[1:], "file:pending")
            if pending and json.loads(pending).get("receiving"):
                break
            time.sleep(0.05)
        else:
            raise AssertionError("Incomplete upload did not reach the lease")
        temp_files = subprocess.check_output(
            ["docker", "compose", "exec", "-T", "front", "find",
             "/var/cache/nginx/client_temp", "/var/cache/nginx/proxy_temp", "-type", "f"],
            stderr=subprocess.PIPE,
        )
        assert temp_files == b""
        assert api("DELETE", room, token=guest)[0] == 200
        try:
            assert connection.getresponse().status >= 400
        except (HTTPException, ConnectionError):
            pass
        assert_room_deleted(room, guest, [permit])
    finally:
        connection.close()
    print("PASS incomplete upload streams without proxy temp files and aborts on room deletion", flush=True)


def file_total():
    # Der Lauf kann einen UTC-Tageswechsel ueberschreiten, daher die Summe ueber
    # alle Tagesschluessel statt eines Datums.
    keys = redis("KEYS", "stat:*:files").split()
    return sum(int(redis("GET", key) or 0) for key in keys), keys


def verify_file_total(before):
    total, keys = file_total()
    assert total > before[0], (before[0], total)
    assert keys and all(0 < int(redis("TTL", key)) <= 7776000 for key in keys), keys
    # Die Tagessumme bleibt eine Summe: kein Schluessel je Datei, Sitzung oder Geraet.
    assert all(key.count(":") == 2 for key in keys), keys
    print("PASS committed transfers raise the daily file total and nothing else", flush=True)


def main():
    origin = urlsplit(ORIGIN)
    assert origin.scheme == "https" and origin.hostname in {"localhost", "127.0.0.1", "::1"}
    if sys.argv[1:] == ["--disabled"]:
        room, host, guest = quick_room()
        assert "fileTransfer" not in api("GET", room + "/state", token=host)[1]
        assert api("GET", room + "/files", token=host)[0] == 404
        assert api("POST", room + "/files/capability", {}, guest)[0] == 404
        assert api("POST", room + "/send", {"index": 1, "text": "synthetic text"}, host)[0] == 200
        assert api("DELETE", room, token=host)[0] == 200
        print("PASS files default off and quick text remains available", flush=True)
        return
    before = file_total()
    verify_quick()
    verify_protected()
    verify_budget()
    verify_memory_headroom()
    verify_expiry()
    verify_end_during_upload()
    verify_file_total(before)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        for call in traceback.extract_tb(error.__traceback__):
            if Path(call.filename).name == Path(__file__).name:
                print(f"{Path(call.filename).name}:{call.lineno} in {call.name}", file=sys.stderr)
        print(f"File acceptance failed ({type(error).__name__})", file=sys.stderr)
        sys.exit(1)

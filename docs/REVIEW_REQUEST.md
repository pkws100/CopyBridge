# CopyBridge · Request for review of the protected QR mode

This file is written in English because the people who can review a key
agreement protocol mostly do not read German. Everything else in this
repository is German-first. The protocol itself is specified in
[PROTECTED_PROFILE.md](PROTECTED_PROFILE.md); this file states what we claim,
what we do not claim, and where we think the soft spots are.

CopyBridge transfers short text between browsers without accounts. Sessions use
Redis with RDB and AOF disabled and expire no later than ten minutes after they
start. Both text modes are available on the public service. The code is
AGPL-3.0-or-later. Independent security review is pending. [CopyBridge](https://copybridge.org/)

File transfer is enabled on the public service for a pilot with sample files.
Review the attachment key separation and replay handling, the quick-mode
plaintext boundary, and the original session expiry across the proxy,
application and Redis. The independent test vectors cover the binary envelope
and text profile. Run adversarial tests against an isolated instance.
[File transfer profile and local test setup](FILE_TRANSFER.md)

## The two modes

| | Quick mode | Protected mode |
|---|---|---|
| Rendezvous | 8-character code, ~40 bits, known to the relay | QR code / invitation link |
| Confidentiality | TLS only — **the relay can read the text** | end-to-end, AES-256-GCM |
| Devices | up to 4 | 2 |
| Resume after reload | yes | no, keys are memory-only |

The first successful join fixes the mode for the session. A protected join
atomically revokes the short code; a typed code into a protected room is
refused, never downgraded.

## What we claim

For the protected mode only, and only against a relay that serves the
*unmodified* client:

1. The relay cannot read message plaintext. It stores base64url AES-256-GCM
   envelopes and never receives the invitation secret.
2. The relay cannot inject or alter a message that a client will display.
   Messages are rejected unless they authenticate under the derived
   directional key with AAD bound to version, session id, transcript hash,
   sender role and sequence.
3. The relay cannot complete the handshake in place of the invited device. It
   does not know the 256-bit invitation secret, so it cannot produce the
   role- and transcript-bound HMAC proof.
4. Each browser requires its own published confirmation and a cryptographically
   verified peer confirmation before sending or displaying a message. The Lua
   script binds confirmations to participant roles and enables message routes
   only after both confirmations have been published. Cryptographic verification
   takes place in the browsers.
5. Session records in Redis expire by the original deadline. Any participant can
   delete those records earlier. Ephemeral ECDH keys stay in the corresponding
   page's memory. Copies in a participant's clipboard or saved files remain
   under that participant's control.

## What we explicitly do not claim

- **No protection against a malicious operator of the web application.** The
  same origin serves the client and relays the messages. Whoever can replace
  the delivered JavaScript gets plaintext and keys. This is inherent to
  browser-delivered end-to-end encryption and is stated in the README and the
  privacy notice. We consider it a limitation, not a solved problem.
- **No identity.** The authentication proves possession of the invitation secret.
  The device may have scanned the starter's screen, opened the invitation link,
  or received a forwarded copy.
- **No anonymity.** The relay sees IP addresses, timing and ciphertext sizes.
- **No protection against a compromised endpoint**, browser extension,
  recipient copies or a screen photographed by a bystander.
- **No legal review** of the privacy texts, and no claim of production
  readiness.

## Soft spots we found ourselves

These are the places we would attack first. We would rather name them than have
them found as surprises.

1. **The deliberate-release interpretation.** Our own requirements document
   asks for mutual key confirmation *and* a deliberate user release before
   activation. We treat the act of displaying the invitation and the act of
   scanning that specific screen or opening a deliberately shared invitation
   link as the release. Key confirmation is automatic and mandatory. This
   interpretation is a documented product decision and an open review question.
   [CB-002, section 5](CODEX_AUFTRAG_E2EE.md)
2. **The relay can deny the protected mode.** It generates and stores the
   rendezvous id, so it can occupy the guest slot with its own public key.
   The substitute key fails authentication and the short code has already been
   revoked. An incomplete handshake expires within 60 seconds or at the original
   session deadline, whichever comes first. The review should assess this
   denial-of-service tradeoff.
3. **IV construction.** The 96-bit IV is eight zero bytes followed by a 32-bit
   sequence counter. Uniqueness rests entirely on the traffic key being
   distinct per session *and* per direction. If that separation were ever
   broken, nonce reuse would follow immediately.
4. **No rekeying.** Each direction has a cap of 32 text messages per session.
   Reaching the cap stops further text sends in that direction.
5. **The invitation link carries the pairing secret.** A copied link includes
   the full secret. The browser strips the fragment via `history.replaceState`
   on arrival. A copy may remain in the starter's clipboard.

## Reproducing the byte contract in five minutes

`reference.py` derives the vector with Python and OpenSSL; `check.py` runs the
shipped browser module under Chromium WebCrypto. Both roles must reproduce QR
proofs, confirmations and envelopes bit-exactly and decrypt the opposite
direction unchanged. The browser part also exercises wrong and reflected
proofs, ordering, replays, invalid curve points and length limits.

```sh
python -m pip install cryptography==50.0.0 playwright==1.56.0
python -m playwright install chromium
python tests/protected-profile/reference.py
python tests/protected-profile/check.py
```

The full acceptance suites for both modes run in CI on every pull request and
on `main`. The protected suite asserts, among other things, that unique
plaintext markers appear in neither a full Redis dump, nor any captured
request body, nor the container logs — while asserting that the ciphertext
*is* present, so the test cannot pass by inspecting the wrong data.

## Where to look

| | |
|---|---|
| Protocol | [PROTECTED_PROFILE.md](PROTECTED_PROFILE.md) |
| Requirements and threat model | [SECURITY_AND_PROTOCOL.md](SECURITY_AND_PROTOCOL.md) |
| Browser crypto | [protected-crypto.js](../public/assets/protected-crypto.js) |
| Handshake state machine | [protected-room.js](../public/assets/protected-room.js) |
| Relay authorization | [session.lua](../src/session.lua) and [server.js](../src/server.js) |
| Test vector and probes | [Protected profile tests](../tests/protected-profile/) and [protected_acceptance.py](../tests/protected_acceptance.py) |

## How to report

Report findings privately using the process in [SECURITY.md](../SECURITY.md).
Use a local instance for intrusive tests. Start the text instance with
`docker compose up --build -d --wait` and open `http://localhost:8080`.
CopyBridge serves this local HTTP exception on loopback. The file acceptance
setup uses an isolated TLS proxy and Redis. [File test setup](FILE_TRANSFER.md)

Findings about the design are as welcome as findings about the code. So is the
answer that the whole approach is unsound; we would rather hear it now.

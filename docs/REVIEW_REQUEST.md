# CopyBridge · Request for review of the protected QR mode

This file is written in English because the people who can review a key
agreement protocol mostly do not read German. Everything else in this
repository is German-first. The protocol itself is specified in
[PROTECTED_PROFILE.md](PROTECTED_PROFILE.md); this file states what we claim,
what we do not claim, and where we think the soft spots are.

CopyBridge moves short text between two browsers. No accounts, no database, no
persistence. Sessions live in Redis without RDB or AOF and expire ten minutes
after they start. The service runs at <https://copybridge.org>, the code is
GPL-2.0, and there has been **no independent security review**. That is what we
are asking for.

The separate [file transfer profile](FILE_TRANSFER.md) can be exercised on an isolated test instance. Its release needs review of the attachment key separation and replay handling, the quick-mode plaintext boundary, and the original session expiry across the proxy, application and Redis. Test vectors cover the binary envelope alongside the existing text profile.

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
4. No message is sent or displayed before both sides' key confirmations are
   present and verified. This is enforced in the browser **and** in the Lua
   script on the relay.
5. A completed session leaves nothing behind: ephemeral ECDH keys per session,
   no key material in `localStorage`, `sessionStorage` or IndexedDB.

## What we explicitly do not claim

- **No protection against a malicious operator of the web application.** The
  same origin serves the client and relays the messages. Whoever can replace
  the delivered JavaScript gets plaintext and keys. This is inherent to
  browser-delivered end-to-end encryption and is stated in the README and the
  privacy notice. We consider it a limitation, not a solved problem.
- **No identity.** Possession of the invitation secret is the only
  authentication. It proves that a device saw the starter's screen or received
  the link; it proves nothing about who operates that device.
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
   scanning that specific screen as the release, and we deliberately added no
   confirmation dialog, because an extra tap buys nothing when the entropy is
   already in the QR code. The key confirmation stayed automatic and
   mandatory. We think this is sound; we may be wrong, and this was a product
   decision made against the written requirement, not an oversight.
2. **The relay can deny the protected mode.** It generates and stores the
   rendezvous id, so it can occupy the guest slot with its own public key.
   It cannot authenticate, so the room is deleted after the 60-second
   handshake deadline and the short code is already revoked — the result is
   denial of service, not a downgrade and not a read. We believe fail-closed is
   the right trade here, but the asymmetry is worth a second opinion.
3. **IV construction.** The 96-bit IV is eight zero bytes followed by a 32-bit
   sequence counter. Uniqueness rests entirely on the traffic key being
   distinct per session *and* per direction. If that separation were ever
   broken, nonce reuse would follow immediately.
4. **No rekeying.** 32 messages per direction per session, then the session is
   done. We chose a hard cap over rekeying complexity.
5. **The invitation link is the key.** A copied link carries the full secret.
   The browser strips the fragment via `history.replaceState` on arrival, but
   the starter's clipboard is outside our reach.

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
| Browser crypto | `public/assets/protected-crypto.js` (~145 lines) |
| Handshake state machine | `public/assets/protected-room.js` |
| Relay authorization | `src/session.lua`, `src/server.js` |
| Test vector and probes | `tests/protected-profile/`, `tests/protected_acceptance.py` |

## How to report

Please use GitHub's private vulnerability reporting, as described in
[SECURITY.md](../SECURITY.md). Please run intrusive tests against a local
instance rather than the public service — `docker compose up` is enough.

Findings about the design are as welcome as findings about the code. So is the
answer that the whole approach is unsound; we would rather hear it now.

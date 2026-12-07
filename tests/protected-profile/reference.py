"""Reproduce the CB-002 vector with Python and OpenSSL-backed cryptography."""

import base64
import hashlib
import hmac
import json
import sys
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


VERSION = "CopyBridge/protected-qr-v1"
FILE_VERSION = "CopyBridge/protected-file-v1"
SUITE = "P256/HKDF-SHA256/HMAC-SHA256/AES256GCM"
VECTOR_FILE = Path(__file__).with_name("vector.json")


def frame(*values):
    fields = [value.encode("utf-8") for value in values]
    return b"".join(len(field).to_bytes(4, "big") + field for field in fields)


def derive(shared, digest, purpose, sender):
    return HKDF(hashes.SHA256(), 32, digest, frame(VERSION, purpose, sender)).derive(shared)


def generate():
    # Public scalars, ID, and invitation secret are deterministic fixtures.
    # The shipped browser always gets fresh, non-extractable private keys.
    keys = [ec.derive_private_key(scalar, ec.SECP256R1()) for scalar in (1, 2)]
    host, guest = [
        key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        ).hex()
        for key in keys
    ]
    session_id = bytes(range(16)).hex()
    invite_secret = bytes(range(32, 64))
    digest = hashlib.sha256(
        frame(VERSION, "qr", SUITE, session_id, "host", host, "guest", guest)
    ).digest()
    vector = {
        "id": session_id,
        "host": host,
        "guest": guest,
        "invite": invite_secret.hex(),
        "transcriptHash": digest.hex(),
        "messages": {},
    }

    for index, role in enumerate(("host", "guest")):
        shared = keys[index].exchange(ec.ECDH(), keys[1 - index].public_key())
        auth = hmac.digest(
            invite_secret, frame(VERSION, "qr-auth", role, digest.hex()), "sha256"
        )
        confirm = hmac.digest(
            derive(shared, digest, "confirmation", role),
            frame(VERSION, "key-confirmed", role, digest.hex()),
            "sha256",
        )
        traffic = AESGCM(derive(shared, digest, "traffic", role))
        messages = []
        for sequence, text in enumerate((
            "\ufeff CB-002 " + role + "\r\n  Prüftext 日本語 🌱\n",
            "zweite Zeile\rmit " + role + "\r\n",
        ), start=1):
            aad = frame(VERSION, "text", session_id, digest.hex(), role, str(sequence))
            cipher = traffic.encrypt(sequence.to_bytes(12, "big"), text.encode("utf-8"), aad)
            messages.append({
                "text": text,
                "ciphertext": base64.urlsafe_b64encode(cipher).rstrip(b"=").decode("ascii"),
            })
        file_id = bytes(range(64 + index * 16, 80 + index * 16)).hex()
        file_index = 1 + index * 2
        filename = f"Übertragung {role} 🌱.bin"
        file_type = "application/octet-stream"
        file_bytes = bytes((0, 255, 13, 10, index, 128)) + f"CB-002 {role}".encode("utf-8")
        metadata = json.dumps(
            {"name": filename, "type": file_type, "size": len(file_bytes)},
            ensure_ascii=False, separators=(",", ":"),
        ).encode("utf-8")
        file_aad = frame(FILE_VERSION, "file", session_id, digest.hex(), role, file_id, str(file_index))
        file_cipher = AESGCM(derive(shared, digest, "file-traffic", role)).encrypt(
            file_index.to_bytes(12, "big"),
            len(metadata).to_bytes(4, "big") + metadata + file_bytes,
            file_aad,
        )
        vector["messages"][role] = {
            "auth": auth.hex(), "confirm": confirm.hex(), "texts": messages,
            "file": {
                "reservation": {"id": file_id, "index": file_index, "role": role},
                "name": filename, "type": file_type, "bytes": file_bytes.hex(), "ciphertext": file_cipher.hex(),
            },
        }
    return vector


def read_vector():
    vector = json.loads(VECTOR_FILE.read_text(encoding="utf-8"))
    assert vector == generate(), "The independent reference disagrees with vector.json"
    return vector


if __name__ == "__main__":
    if sys.argv[1:] == ["--write"]:
        VECTOR_FILE.write_text(
            json.dumps(generate(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    else:
        read_vector()
        print("PASS independent Python/OpenSSL protected QR text and file reference")

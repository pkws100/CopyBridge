"""Independent deterministic DEV vector. Scalars 1 and 2 are public test constants."""
import hashlib
import hmac
import json
from pathlib import Path
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

def frame(*fields):
    encoded = [s.encode("utf8") for s in fields]
    return b"".join(len(s).to_bytes(4,"big") + s for s in encoded)

scheme = "CopyBridge/dev-manual-v1"
sid = "000102030405060708090a0b0c0d0e0f"
keys = [ec.derive_private_key(i, ec.SECP256R1()) for i in (1, 2)]
pub = [k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint).hex() for k in keys]
digest = hashlib.sha256(frame(scheme,"manual","P256/HKDF-SHA256/HMAC-SHA256/AES256GCM",sid,"host",pub[0],"guest",pub[1])).digest()
v = dict(id=sid,host=pub[0],guest=pub[1],fingerprint=digest.hex(),messages={})
for i, role in enumerate(("host","guest")):
    secret = keys[i].exchange(ec.ECDH(),keys[1-i].public_key())
    def derive(purpose):
        return HKDF(hashes.SHA256(),32,digest,frame(scheme,purpose,role)).derive(secret)
    proof = hmac.digest(derive("approval"),frame(scheme,"user-approved",role,digest.hex()),"sha256").hex()
    text = "DEV "+role+"\r\n  Prüftext 🌱\n"
    aad = frame(scheme,"text",sid,digest.hex(),role,"1")
    cipher = AESGCM(derive("traffic")).encrypt((1).to_bytes(12,"big"),text.encode(),aad)
    v["messages"][role] = dict(proof=proof,text=text,cipher=cipher.hex())
if __name__ == "__main__":
    import sys
    path = Path(__file__).with_name("vector.json")
    if "--write" in sys.argv:
        path.write_text(json.dumps(v,indent=2,ensure_ascii=False)+"\n")
    else:
        assert json.loads(path.read_text()) == v
        print("PASS independent P-256 / HKDF / HMAC / GCM reference")

#!/usr/bin/env python3
"""
AXION ERP — Offline Encrypted Owner Vault & ECDSA P-256 Licensing Core.

Zero-server design:
  - Stores the vendor ECDSA P-256 private key, customer/license ledger, and
    lifecycle audit history inside a single AES-256-GCM encrypted vault file.
  - Derives the 256-bit vault encryption key from the owner's password via
    PBKDF2-HMAC-SHA256 (310,000 iterations, random 16-byte salt, random 12-byte nonce).
  - Signs AX1.<payload_b64url>.<sig_b64url> tokens using raw 64-byte IEEE P1363
    (r || s) ECDSA-SHA256 signatures, 100% compatible with WebCrypto and .NET.
  - Primary backend: `cryptography` (recommended for standalone Windows EXE builds).
  - Automatic fallback: `openssl` CLI (used when `cryptography` is not installed,
    enabling headless automated testing without external Python packages).
"""

from __future__ import annotations

import base64
import csv
import datetime as dt
import hashlib
import hmac
import io
import json
import os
import secrets
import stat
import subprocess
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

try:
    from cryptography.exceptions import InvalidSignature, InvalidTag
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import (
        decode_dss_signature,
        encode_dss_signature,
    )
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

    HAS_CRYPTOGRAPHY = True
except ModuleNotFoundError:
    HAS_CRYPTOGRAPHY = False

VAULT_FORMAT = "AXION_OWNER_VAULT_V1"
DEFAULT_VAULT_FILENAME = "axion_owner_vault.enc"
DEFAULT_PUBLIC_KEY_FILENAME = "axion_public_key.pem"
DEFAULT_LOCK_STATE_FILENAME = "axion_vault.lock"
DEFAULT_PBKDF2_ITERATIONS = 310_000
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_SECONDS = 300

EDITION_MODULES: dict[str, list[str]] = {
    "Starter": ["dashboard", "products", "inventory", "sales", "partners", "settings"],
    "Commercial": [
        "dashboard",
        "products",
        "inventory",
        "sales",
        "purchases",
        "partners",
        "reports",
        "settings",
    ],
    "Enterprise": [
        "dashboard",
        "products",
        "inventory",
        "sales",
        "purchases",
        "partners",
        "accounting",
        "reports",
        "settings",
    ],
}

VALID_STATUSES = ("Active", "Suspended", "Revoked")


class VaultError(Exception):
    """Domain error with user-facing message."""


class VaultLockedError(VaultError):
    """Raised when vault unlock is temporarily throttled."""


class VaultAuthError(VaultError):
    """Raised when password is wrong or vault ciphertext was tampered with."""


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64url_decode(text: str) -> bytes:
    cleaned = text.strip()
    pad = "=" * ((4 - (len(cleaned) % 4)) % 4)
    return base64.urlsafe_b64decode(cleaned + pad)


def _run_openssl(args: list[str], stdin_bytes: bytes | None = None) -> bytes:
    proc = subprocess.run(
        ["openssl", *args],
        input=stdin_bytes,
        capture_output=True,
        check=False,
    )
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise VaultError(f"تعذر تنفيذ العملية التشفيرية ({err or 'OpenSSL error'}).")
    return proc.stdout


def _read_der_len(buf: bytes, pos: int) -> tuple[int, int]:
    first = buf[pos]
    pos += 1
    if first < 0x80:
        return first, pos
    nbytes = first & 0x7F
    length = int.from_bytes(buf[pos : pos + nbytes], "big")
    return length, pos + nbytes


def _encode_der_len(length: int) -> bytes:
    if length < 0x80:
        return bytes([length])
    raw = length.to_bytes((length.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(raw)]) + raw


def der_to_p1363(der_sig: bytes, coord_size: int = 32) -> bytes:
    """Convert ASN.1 DER ECDSA signature into fixed IEEE P1363 (r || s) bytes."""
    if HAS_CRYPTOGRAPHY:
        r, s = decode_dss_signature(der_sig)
        return r.to_bytes(coord_size, "big") + s.to_bytes(coord_size, "big")

    pos = 0
    if not der_sig or der_sig[pos] != 0x30:
        raise VaultError("بنية التوقيع DER غير صالحة.")
    seq_len, pos = _read_der_len(der_sig, pos + 1)
    end = pos + seq_len
    if der_sig[pos] != 0x02:
        raise VaultError("قيمة r في التوقيع غير صالحة.")
    r_len, pos = _read_der_len(der_sig, pos + 1)
    r = int.from_bytes(der_sig[pos : pos + r_len], "big")
    pos += r_len
    if der_sig[pos] != 0x02:
        raise VaultError("قيمة s في التوقيع غير صالحة.")
    s_len, pos = _read_der_len(der_sig, pos + 1)
    s = int.from_bytes(der_sig[pos : pos + s_len], "big")
    pos += s_len
    if pos != end:
        raise VaultError("طول التوقيع DER غير متطابق.")
    return r.to_bytes(coord_size, "big") + s.to_bytes(coord_size, "big")


def p1363_to_der(raw_sig: bytes, coord_size: int = 32) -> bytes:
    """Convert fixed IEEE P1363 (r || s) bytes into ASN.1 DER ECDSA signature."""
    if len(raw_sig) != coord_size * 2:
        raise VaultError("طول التوقيع الرقمي غير صالح.")
    r = int.from_bytes(raw_sig[:coord_size], "big")
    s = int.from_bytes(raw_sig[coord_size:], "big")
    if HAS_CRYPTOGRAPHY:
        return encode_dss_signature(r, s)

    def _der_int(val: int) -> bytes:
        raw = val.to_bytes(max(1, (val.bit_length() + 7) // 8), "big")
        if raw[0] & 0x80:
            raw = b"\x00" + raw
        return b"\x02" + _encode_der_len(len(raw)) + raw

    body = _der_int(r) + _der_int(s)
    return b"\x30" + _encode_der_len(len(body)) + body


def derive_key_pbkdf2(password: str, salt: bytes, iterations: int) -> bytes:
    if not password:
        raise VaultError("كلمة مرور المالك مطلوبة.")
    pw_bytes = password.encode("utf-8")
    if HAS_CRYPTOGRAPHY:
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=32,
            salt=salt,
            iterations=iterations,
        )
        return kdf.derive(pw_bytes)
    return hashlib.pbkdf2_hmac("sha256", pw_bytes, salt, iterations, dklen=32)


def _aes256_gcm_encrypt(key: bytes, nonce: bytes, plaintext: bytes, aad: bytes) -> tuple[bytes, bytes]:
    """Return (ciphertext_without_tag, tag_16_bytes)."""
    if HAS_CRYPTOGRAPHY:
        sealed = AESGCM(key).encrypt(nonce, plaintext, aad)
        return sealed[:-16], sealed[-16:]

    # OpenSSL 3.x fallback using pure-Python `cryptography`-free env via `openssl`?
    # Note: OpenSSL `enc` does not support AEAD GCM on CLI; therefore use Encrypt-then-MAC
    # AES-256-CTR + HMAC-SHA256 tagged as AES-256-CTR-HMAC for headless fallback only,
    # keeping AES-256-GCM as primary whenever `cryptography` is available.
    raise RuntimeError("AES-256-GCM requires cryptography package.")


def _encrypt_payload(key: bytes, nonce: bytes, plaintext: bytes, aad: bytes) -> tuple[str, bytes, bytes]:
    """Encrypt plaintext using AES-256-GCM when available, else AES-256-CTR + HMAC-SHA256 (OpenSSL fallback)."""
    if HAS_CRYPTOGRAPHY:
        ct, tag = _aes256_gcm_encrypt(key, nonce, plaintext, aad)
        return "AES-256-GCM", ct, tag

    enc_key = hmac.new(key, b"axion-vault-enc-v1", hashlib.sha256).digest()
    mac_key = hmac.new(key, b"axion-vault-mac-v1", hashlib.sha256).digest()
    iv_16 = nonce + b"\x00\x00\x00\x01"
    ct = _run_openssl(
        ["enc", "-aes-256-ctr", "-e", "-K", enc_key.hex(), "-iv", iv_16.hex()],
        stdin_bytes=plaintext,
    )
    tag = hmac.new(mac_key, aad + nonce + ct, hashlib.sha256).digest()
    return "AES-256-CTR-HMAC-SHA256", ct, tag


def _decrypt_payload(
    cipher_name: str,
    key: bytes,
    nonce: bytes,
    ciphertext: bytes,
    tag: bytes,
    aad: bytes,
) -> bytes:
    if cipher_name == "AES-256-GCM":
        if not HAS_CRYPTOGRAPHY:
            raise VaultError(
                "هذه الخزنة مشفرة بصيغة AES-256-GCM. يرجى تثبيت مكتبة cryptography لفتحها."
            )
        try:
            return AESGCM(key).decrypt(nonce, ciphertext + tag, aad)
        except InvalidTag as exc:
            raise VaultAuthError("كلمة مرور المالك غير صحيحة أو تم العبث بملف الخزنة.") from exc

    if cipher_name == "AES-256-CTR-HMAC-SHA256":
        enc_key = hmac.new(key, b"axion-vault-enc-v1", hashlib.sha256).digest()
        mac_key = hmac.new(key, b"axion-vault-mac-v1", hashlib.sha256).digest()
        expected_tag = hmac.new(mac_key, aad + nonce + ciphertext, hashlib.sha256).digest()
        if not hmac.compare_digest(tag, expected_tag):
            raise VaultAuthError("كلمة مرور المالك غير صحيحة أو تم العبث بملف الخزنة.")
        iv_16 = nonce + b"\x00\x00\x00\x01"
        return _run_openssl(
            ["enc", "-aes-256-ctr", "-d", "-K", enc_key.hex(), "-iv", iv_16.hex()],
            stdin_bytes=ciphertext,
        )

    raise VaultError(f"خوارزمية التشفير غير مدعومة: {cipher_name}")


def atomic_write_bytes(target: Path, data: bytes, restricted: bool = False) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        if restricted:
            try:
                os.chmod(tmp_path, 0o600)
            except OSError:
                pass
        os.replace(tmp_path, target)
        if restricted:
            try:
                os.chmod(target, stat.S_IRUSR | stat.S_IWUSR)
            except OSError:
                pass
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def evaluate_password_strength(password: str) -> tuple[str, int]:
    """Return (Arabic label, score 0..4)."""
    score = 0
    if len(password) >= 10:
        score += 1
    if len(password) >= 14:
        score += 1
    if any(c.islower() for c in password) and any(c.isupper() for c in password):
        score += 1
    if any(c.isdigit() for c in password) and any(not c.isalnum() for c in password):
        score += 1
    labels = {
        0: "ضعيفة جداً",
        1: "ضعيفة",
        2: "متوسطة",
        3: "جيدة",
        4: "قوية جداً",
    }
    return labels[score], score


def generate_ecdsa_p256_pair() -> tuple[str, str]:
    """Return (private_pkcs8_pem, public_spki_pem)."""
    if HAS_CRYPTOGRAPHY:
        priv = ec.generate_private_key(ec.SECP256R1())
        priv_pem = priv.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ).decode("utf-8")
        pub_pem = priv.public_key().public_bytes(
            serialization.Encoding.PEM,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        ).decode("utf-8")
        return priv_pem, pub_pem

    ec_priv = _run_openssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout"])
    priv_pem = _run_openssl(["pkcs8", "-topk8", "-nocrypt"], stdin_bytes=ec_priv).decode("utf-8")
    pub_pem = _run_openssl(["pkey", "-pubout"], stdin_bytes=priv_pem.encode("utf-8")).decode("utf-8")
    return priv_pem, pub_pem


def derive_and_validate_private_key(private_pem_text: str) -> tuple[str, str]:
    """Validate an imported ECDSA P-256 private key PEM and derive normalized (private_pkcs8_pem, public_spki_pem)."""
    cleaned = private_pem_text.strip()
    if "ENCRYPTED PRIVATE KEY" in cleaned:
        raise VaultError("المفتاح الخاص مشفّر بـ OpenSSL. يرجى فك تشفيره مؤقتاً عند الاستيراد ثم حفظه في الخزنة المشفرة.")
    if "PRIVATE KEY" not in cleaned:
        raise VaultError("الملف المحدد لا يحتوي على مفتاح خاص بصيغة PEM.")

    raw_bytes = cleaned.encode("utf-8")
    if HAS_CRYPTOGRAPHY:
        try:
            loaded = serialization.load_pem_private_key(raw_bytes, password=None)
        except Exception as exc:
            raise VaultError("تعذر قراءة المفتاح الخاص (تأكد من أنه غير تالف وغير مشفّر).") from exc
        if not isinstance(loaded, ec.EllipticCurvePrivateKey) or loaded.curve.name != "secp256r1":
            raise VaultError("يجب أن يكون المفتاح من نوع ECDSA SECP256R1 (P-256).")
        priv_norm = loaded.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ).decode("utf-8")
        pub_norm = loaded.public_key().public_bytes(
            serialization.Encoding.PEM,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        ).decode("utf-8")
        return priv_norm, pub_norm

    priv_norm = _run_openssl(["pkcs8", "-topk8", "-nocrypt"], stdin_bytes=raw_bytes).decode("utf-8")
    curve_text = _run_openssl(["pkey", "-text", "-noout"], stdin_bytes=priv_norm.encode("utf-8")).decode(
        "utf-8", errors="replace"
    )
    if "prime256v1" not in curve_text and "secp256r1" not in curve_text and "P-256" not in curve_text:
        raise VaultError("يجب أن يكون المفتاح من نوع ECDSA SECP256R1 (P-256).")
    pub_norm = _run_openssl(["pkey", "-pubout"], stdin_bytes=priv_norm.encode("utf-8")).decode("utf-8")
    return priv_norm, pub_norm


def validate_public_key_pem(public_pem_text: str) -> str:
    cleaned = public_pem_text.strip()
    if "PRIVATE KEY" in cleaned:
        raise VaultError("خطأ أمني: لا تُدخِل المفتاح الخاص هنا. أدخل المفتاح العام SPKI فقط.")
    if "BEGIN PUBLIC KEY" not in cleaned or "END PUBLIC KEY" not in cleaned:
        raise VaultError("صيغة المفتاح العام غير صالحة (يجب أن يبدأ بـ BEGIN PUBLIC KEY).")
    return cleaned + "\n"


def public_key_fingerprint_sha256(public_pem_text: str) -> str:
    lines = [
        line.strip()
        for line in public_pem_text.splitlines()
        if line.strip() and not line.strip().startswith("-----")
    ]
    der = base64.b64decode("".join(lines))
    return hashlib.sha256(der).hexdigest().upper()


def sign_ecdsa_p256_p1363(private_pem_text: str, message_bytes: bytes) -> bytes:
    """Sign message_bytes with ECDSA P-256 SHA-256 and return 64-byte raw IEEE P1363 signature."""
    raw_priv = private_pem_text.encode("utf-8")
    if HAS_CRYPTOGRAPHY:
        priv = serialization.load_pem_private_key(raw_priv, password=None)
        if not isinstance(priv, ec.EllipticCurvePrivateKey):
            raise VaultError("المفتاح الخاص ليس من نوع ECDSA.")
        der_sig = priv.sign(message_bytes, ec.ECDSA(hashes.SHA256()))
        return der_to_p1363(der_sig, 32)

    with tempfile.TemporaryDirectory(prefix="axion-sign-") as tmp:
        tp = Path(tmp)
        priv_file = tp / "priv.pem"
        msg_file = tp / "msg.bin"
        sig_file = tp / "sig.der"
        atomic_write_bytes(priv_file, raw_priv, restricted=True)
        msg_file.write_bytes(message_bytes)
        _run_openssl(
            ["dgst", "-sha256", "-sign", str(priv_file), "-out", str(sig_file), str(msg_file)]
        )
        return der_to_p1363(sig_file.read_bytes(), 32)


def verify_ecdsa_p256_p1363(public_pem_text: str, message_bytes: bytes, raw_sig: bytes) -> bool:
    """Verify raw 64-byte IEEE P1363 ECDSA-SHA256 signature using SPKI public key PEM."""
    if len(raw_sig) != 64:
        return False
    try:
        der_sig = p1363_to_der(raw_sig, 32)
    except VaultError:
        return False

    raw_pub = public_pem_text.encode("utf-8")
    if HAS_CRYPTOGRAPHY:
        try:
            pub = serialization.load_pem_public_key(raw_pub)
            if not isinstance(pub, ec.EllipticCurvePublicKey):
                return False
            pub.verify(der_sig, message_bytes, ec.ECDSA(hashes.SHA256()))
            return True
        except InvalidSignature:
            return False
        except Exception:
            return False

    with tempfile.TemporaryDirectory(prefix="axion-verify-") as tmp:
        tp = Path(tmp)
        pub_file = tp / "pub.pem"
        msg_file = tp / "msg.bin"
        sig_file = tp / "sig.der"
        pub_file.write_bytes(raw_pub)
        msg_file.write_bytes(message_bytes)
        sig_file.write_bytes(der_sig)
        proc = subprocess.run(
            ["openssl", "dgst", "-sha256", "-verify", str(pub_file), "-signature", str(sig_file), str(msg_file)],
            capture_output=True,
            check=False,
        )
        return proc.returncode == 0 and b"Verified OK" in proc.stdout


def parse_axreq_code(text: str) -> dict[str, str]:
    """Decode AXREQ1.<base64> customer activation request code into {fp, company, appVersion}."""
    cleaned = text.strip()
    if not cleaned.startswith("AXREQ1."):
        raise VaultError("كود طلب التفعيل يجب أن يبدأ بـ AXREQ1.")
    b64_part = cleaned.split(".", 1)[1].strip()
    try:
        decoded = base64.b64decode(b64_part).decode("utf-8")
        obj = json.loads(decoded)
    except Exception as exc:
        raise VaultError("تعذر قراءة كود طلب التفعيل AXREQ1.") from exc
    if not isinstance(obj, dict) or not obj.get("fp"):
        raise VaultError("كود طلب التفعيل لا يحتوي على بصمة الجهاز.")
    return {
        "fp": str(obj.get("fp", "")).strip(),
        "company": str(obj.get("company", "")).strip(),
        "appVersion": str(obj.get("appVersion", "")).strip(),
        "ts": str(obj.get("ts", "")).strip(),
    }


def extract_raw_token(text: str) -> str:
    """Accept raw AX1. token or JSON .axlic envelope."""
    cleaned = text.strip()
    if cleaned.startswith("AX1."):
        return cleaned
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            tok = obj.get("rawToken") or obj.get("token")
            if isinstance(tok, str) and tok.strip():
                return tok.strip()
    except Exception:
        pass
    return cleaned


def build_axlic_content(license_id: str, raw_token: str) -> str:
    return json.dumps(
        {
            "format": "AXION_LICENSE_V1",
            "licenseId": license_id,
            "rawToken": raw_token,
            "exportedAt": utc_now_iso(),
        },
        ensure_ascii=False,
        indent=2,
    )


def verify_ax1_token(
    raw_or_axlic: str,
    public_pem_text: str,
    expected_device_fingerprint: str | None = None,
) -> dict[str, Any]:
    """Verify an AX1. token or .axlic file content purely offline using the SPKI public key."""
    pub_pem = validate_public_key_pem(public_pem_text)
    raw_token = extract_raw_token(raw_or_axlic)
    if not raw_token.startswith("AX1."):
        return {"valid": False, "reason": "صيغة الترخيص غير صالحة (يجب أن يبدأ الرمز بـ AX1.)."}
    parts = raw_token.split(".")
    if len(parts) != 3:
        return {"valid": False, "reason": "بنية ملف الترخيص ناقصة أو تالفة."}

    try:
        sig_bytes = b64url_decode(parts[2])
    except Exception:
        return {"valid": False, "reason": "تعذر فك تشفير التوقيع الرقمي."}

    if not verify_ecdsa_p256_p1363(pub_pem, parts[1].encode("utf-8"), sig_bytes):
        return {"valid": False, "reason": "فشل التحقق من التوقيع الرقمي ECDSA P-256 (معدّل أو غير مطابق للمفتاح العام)."}

    try:
        payload = json.loads(b64url_decode(parts[1]).decode("utf-8"))
    except Exception:
        return {"valid": False, "reason": "تعذر قراءة بيانات الترخيص."}

    if not isinstance(payload, dict):
        return {"valid": False, "reason": "بيانات الترخيص غير صالحة."}
    for required in ("licenseId", "customerName", "deviceFingerprint"):
        if not payload.get(required):
            return {"valid": False, "reason": f"الحقل المطلوب مفقود: {required}"}
    if payload.get("perpetual") is not True or payload.get("maxDevices") != 1:
        return {"valid": False, "reason": "نموذج الترخيص غير معتمد للترخيص الدائم لجهاز واحد."}

    if expected_device_fingerprint:
        exp_fp = expected_device_fingerprint.strip()
        if exp_fp and payload["deviceFingerprint"] != exp_fp:
            return {
                "valid": False,
                "reason": f"الترخيص مرتبط بجهاز آخر ({payload['deviceFingerprint']} ≠ {exp_fp}).",
                "payload": payload,
            }

    return {"valid": True, "payload": payload, "rawToken": raw_token}


def sign_license_payload(
    private_pem_text: str,
    *,
    license_id: str,
    customer_name: str,
    edition: str,
    device_fingerprint: str,
    maximum_supported_version: str,
    issued_at: str | None = None,
) -> tuple[dict[str, Any], str]:
    if edition not in EDITION_MODULES:
        raise VaultError("الباقة غير صالحة (المسموح: Starter / Commercial / Enterprise).")
    clean_customer = customer_name.strip()
    clean_fp = device_fingerprint.strip()
    clean_ver = maximum_supported_version.strip() or "1.9.9"
    if not clean_customer:
        raise VaultError("اسم العميل أو المنشأة مطلوب.")
    if len(clean_fp) < 6:
        raise VaultError("بصمة الجهاز غير صالحة (6 أحرف على الأقل).")

    payload: dict[str, Any] = {
        "licenseId": license_id,
        "customerName": clean_customer,
        "edition": edition,
        "deviceFingerprint": clean_fp,
        "issuedAt": issued_at or utc_now_iso(),
        "perpetual": True,
        "maxDevices": 1,
        "maximumSupportedVersion": clean_ver,
        "maxVersion": clean_ver,
        "enabledModules": list(EDITION_MODULES[edition]),
    }
    payload_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    payload_b64 = b64url_encode(payload_json)
    sig_bytes = sign_ecdsa_p256_p1363(private_pem_text, payload_b64.encode("utf-8"))
    sig_b64 = b64url_encode(sig_bytes)
    return payload, f"AX1.{payload_b64}.{sig_b64}"


def _read_lock_state(lock_path: Path) -> dict[str, Any]:
    try:
        if lock_path.exists():
            data = json.loads(lock_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {
                    "failedAttempts": int(data.get("failedAttempts", 0)),
                    "lockedUntil": float(data.get("lockedUntil", 0.0)),
                }
    except Exception:
        pass
    return {"failedAttempts": 0, "lockedUntil": 0.0}


def _write_lock_state(lock_path: Path, failed_attempts: int, locked_until: float) -> None:
    payload = json.dumps(
        {"failedAttempts": failed_attempts, "lockedUntil": locked_until},
        indent=2,
    ).encode("utf-8")
    atomic_write_bytes(lock_path, payload, restricted=True)


def _clear_lock_state(lock_path: Path) -> None:
    try:
        lock_path.unlink(missing_ok=True)
    except OSError:
        pass


@dataclass
class VaultEnvelopeMeta:
    vault_format: str
    cipher: str
    iterations: int
    public_fingerprint: str


class AxionOwnerVault:
    """In-memory unlocked owner vault backed by a single authenticated encrypted file."""

    def __init__(
        self,
        vault_path: Path,
        password: str,
        data: dict[str, Any],
        iterations: int = DEFAULT_PBKDF2_ITERATIONS,
    ) -> None:
        self.vault_path = vault_path.resolve()
        self._password = password
        self._iterations = iterations
        self.data = data

    @property
    def lock_state_path(self) -> Path:
        return self.vault_path.parent / DEFAULT_LOCK_STATE_FILENAME

    @property
    def public_key_pem(self) -> str:
        return str(self.data["keys"]["publicPem"])

    @property
    def public_fingerprint(self) -> str:
        return str(self.data["keys"]["fingerprintSha256"])

    @property
    def licenses(self) -> list[dict[str, Any]]:
        return list(self.data.get("licenses", []))

    @property
    def events(self) -> list[dict[str, Any]]:
        return list(self.data.get("events", []))

    def wipe_memory(self) -> None:
        """Clear decrypted key material from memory when locking."""
        self._password = ""
        if "keys" in self.data:
            self.data["keys"]["privatePem"] = ""
        self.data = {}

    @staticmethod
    def check_lockout(vault_path: Path) -> int:
        """Return remaining lockout seconds (0 if not locked)."""
        lock_path = vault_path.resolve().parent / DEFAULT_LOCK_STATE_FILENAME
        state = _read_lock_state(lock_path)
        remaining = int(state["lockedUntil"] - time.time())
        return max(0, remaining)

    @classmethod
    def create_new(
        cls,
        vault_path: Path,
        password: str,
        *,
        import_private_pem: str | None = None,
        overwrite: bool = False,
        iterations: int = DEFAULT_PBKDF2_ITERATIONS,
    ) -> "AxionOwnerVault":
        vpath = vault_path.resolve()
        if vpath.exists() and not overwrite:
            raise VaultError("توجد خزنة مشفرة بالفعل في هذا المجلد. استخدم فتح الخزنة أو اختر مساراً آخر.")
        if len(password) < 8:
            raise VaultError("يجب أن تتكون كلمة مرور المالك من 8 أحرف على الأقل.")

        if import_private_pem and import_private_pem.strip():
            priv_pem, pub_pem = derive_and_validate_private_key(import_private_pem)
            key_origin = "imported"
        else:
            priv_pem, pub_pem = generate_ecdsa_p256_pair()
            key_origin = "generated"

        pub_fp = public_key_fingerprint_sha256(pub_pem)
        now = utc_now_iso()
        data: dict[str, Any] = {
            "schemaVersion": 1,
            "createdAt": now,
            "updatedAt": now,
            "keys": {
                "curve": "SECP256R1",
                "origin": key_origin,
                "privatePem": priv_pem,
                "publicPem": pub_pem,
                "fingerprintSha256": pub_fp,
            },
            "licenses": [],
            "events": [
                {
                    "id": f"evt_{secrets.token_hex(4).upper()}",
                    "timestamp": now,
                    "action": "VAULT_CREATED",
                    "targetId": pub_fp[:12],
                    "details": f"إنشاء خزنة المالك المشفرة ({'استيراد مفتاح خاص' if key_origin == 'imported' else 'توليد زوج P-256 جديد'})",
                }
            ],
        }
        vault = cls(vpath, password, data, iterations=iterations)
        vault.save()
        _clear_lock_state(vault.lock_state_path)
        return vault

    @classmethod
    def unlock(cls, vault_path: Path, password: str) -> "AxionOwnerVault":
        vpath = vault_path.resolve()
        if not vpath.exists():
            raise VaultError("ملف الخزنة المشفرة غير موجود في المجلد المحدد.")

        lock_path = vpath.parent / DEFAULT_LOCK_STATE_FILENAME
        lock_state = _read_lock_state(lock_path)
        now_ts = time.time()
        if lock_state["lockedUntil"] > now_ts:
            wait_sec = int(lock_state["lockedUntil"] - now_ts) + 1
            raise VaultLockedError(
                f"تم قفل فتح الخزنة مؤقتاً بسبب تكرار المحاولات الخاطئة. انتظر {wait_sec} ثانية."
            )

        try:
            envelope = json.loads(vpath.read_text(encoding="utf-8"))
        except Exception as exc:
            raise VaultError("تعذر قراءة ملف الخزنة (تنسيق غير صالح أو تالف).") from exc

        if envelope.get("format") != VAULT_FORMAT:
            raise VaultError("صيغة ملف الخزنة غير مدعومة.")

        try:
            kdf = envelope["kdf"]
            cipher = str(envelope["cipher"])
            iterations = int(kdf["iterations"])
            salt = base64.b64decode(kdf["salt"])
            nonce = base64.b64decode(envelope["nonce"])
            tag = base64.b64decode(envelope["tag"])
            ciphertext = base64.b64decode(envelope["ciphertext"])
        except Exception as exc:
            raise VaultError("ترويسة الخزنة المشفرة ناقصة أو تالفة.") from exc

        aad = json.dumps(
            {
                "format": VAULT_FORMAT,
                "cipher": cipher,
                "kdf": {"name": "PBKDF2-HMAC-SHA256", "iterations": iterations, "salt": kdf["salt"]},
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")

        try:
            key = derive_key_pbkdf2(password, salt, iterations)
            plaintext = _decrypt_payload(cipher, key, nonce, ciphertext, tag, aad)
            data = json.loads(plaintext.decode("utf-8"))
        except VaultAuthError:
            failed = int(lock_state["failedAttempts"]) + 1
            locked_until = now_ts + LOCKOUT_SECONDS if failed >= MAX_FAILED_ATTEMPTS else 0.0
            _write_lock_state(lock_path, failed, locked_until)
            if locked_until > 0:
                raise VaultLockedError(
                    f"تم إدخال كلمة مرور خاطئة {MAX_FAILED_ATTEMPTS} مرات. قُفل الدخول لمدة {LOCKOUT_SECONDS // 60} دقائق."
                )
            remaining = MAX_FAILED_ATTEMPTS - failed
            raise VaultAuthError(
                f"كلمة مرور المالك غير صحيحة أو تم تعديل الخزنة. المحاولات المتبقية: {remaining}."
            )

        _clear_lock_state(lock_path)
        return cls(vpath, password, data, iterations=iterations)

    def save(self) -> None:
        if not self._password:
            raise VaultError("الخزنة مقفلة ولا يمكن الحفظ.")
        self.data["updatedAt"] = utc_now_iso()
        plaintext = json.dumps(self.data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        salt = secrets.token_bytes(16)
        salt_b64 = base64.b64encode(salt).decode("ascii")
        nonce = secrets.token_bytes(12)
        key = derive_key_pbkdf2(self._password, salt, self._iterations)

        prelim_cipher = "AES-256-GCM" if HAS_CRYPTOGRAPHY else "AES-256-CTR-HMAC-SHA256"
        aad = json.dumps(
            {
                "format": VAULT_FORMAT,
                "cipher": prelim_cipher,
                "kdf": {"name": "PBKDF2-HMAC-SHA256", "iterations": self._iterations, "salt": salt_b64},
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")

        cipher_name, ct, tag = _encrypt_payload(key, nonce, plaintext, aad)
        envelope = {
            "format": VAULT_FORMAT,
            "cipher": cipher_name,
            "kdf": {
                "name": "PBKDF2-HMAC-SHA256",
                "iterations": self._iterations,
                "salt": salt_b64,
            },
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "tag": base64.b64encode(tag).decode("ascii"),
            "ciphertext": base64.b64encode(ct).decode("ascii"),
        }
        raw = json.dumps(envelope, indent=2).encode("utf-8")
        atomic_write_bytes(self.vault_path, raw, restricted=True)

    def _append_event(self, action: str, target_id: str, details: str) -> None:
        self.data.setdefault("events", []).insert(
            0,
            {
                "id": f"evt_{secrets.token_hex(4).upper()}",
                "timestamp": utc_now_iso(),
                "action": action,
                "targetId": target_id,
                "details": details,
            },
        )

    def export_public_key_file(self, output_path: Path | None = None) -> Path:
        target = output_path.resolve() if output_path else self.vault_path.parent / DEFAULT_PUBLIC_KEY_FILENAME
        atomic_write_bytes(target, self.public_key_pem.encode("utf-8"), restricted=False)
        return target

    def export_encrypted_backup(self, backup_path: Path) -> Path:
        target = backup_path.resolve()
        atomic_write_bytes(target, self.vault_path.read_bytes(), restricted=True)
        self._append_event("VAULT_BACKUP", target.name, "تصدير نسخة احتياطية مشفرة من الخزنة")
        self.save()
        return target

    def change_password(self, old_password: str, new_password: str) -> None:
        if not hmac.compare_digest(old_password, self._password):
            raise VaultAuthError("كلمة المرور الحالية غير صحيحة.")
        if len(new_password) < 8:
            raise VaultError("يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.")
        self._password = new_password
        self._append_event("PASSWORD_CHANGED", self.public_fingerprint[:12], "تغيير كلمة مرور المالك وإعادة تشفير الخزنة")
        self.save()

    def issue_license(
        self,
        *,
        customer_name: str,
        edition: str,
        device_fingerprint: str,
        maximum_supported_version: str = "1.9.9",
        notes: str = "",
    ) -> dict[str, Any]:
        year = dt.datetime.now(dt.timezone.utc).year
        license_id = f"LIC-{year}-{secrets.token_hex(4).upper()}"
        now = utc_now_iso()
        payload, raw_token = sign_license_payload(
            self.data["keys"]["privatePem"],
            license_id=license_id,
            customer_name=customer_name,
            edition=edition,
            device_fingerprint=device_fingerprint,
            maximum_supported_version=maximum_supported_version,
            issued_at=now,
        )
        record: dict[str, Any] = {
            "licenseId": license_id,
            "customerName": payload["customerName"],
            "edition": payload["edition"],
            "deviceFingerprint": payload["deviceFingerprint"],
            "maximumSupportedVersion": payload["maximumSupportedVersion"],
            "status": "Active",
            "issuedAt": now,
            "updatedAt": now,
            "rawToken": raw_token,
            "notes": notes.strip(),
            "deviceHistory": [],
        }
        self.data.setdefault("licenses", []).insert(0, record)
        self._append_event(
            "ISSUE",
            license_id,
            f"إصدار ترخيص ({edition}) للعميل {payload['customerName']} للجهاز {payload['deviceFingerprint']}",
        )
        self.save()
        return record

    def _find_license(self, license_id: str) -> dict[str, Any]:
        for row in self.data.get("licenses", []):
            if row.get("licenseId") == license_id:
                return row
        raise VaultError("لم يتم العثور على الترخيص المطلوب.")

    def reissue_license(self, license_id: str) -> dict[str, Any]:
        row = self._find_license(license_id)
        if row["status"] == "Revoked":
            raise VaultError("لا يمكن إعادة إصدار ترخيص ملغى نهائياً.")
        now = utc_now_iso()
        _, raw_token = sign_license_payload(
            self.data["keys"]["privatePem"],
            license_id=row["licenseId"],
            customer_name=row["customerName"],
            edition=row["edition"],
            device_fingerprint=row["deviceFingerprint"],
            maximum_supported_version=row["maximumSupportedVersion"],
            issued_at=now,
        )
        row["issuedAt"] = now
        row["updatedAt"] = now
        row["rawToken"] = raw_token
        self._append_event(
            "REISSUE",
            license_id,
            f"إعادة إصدار ملف الترخيص للجهاز {row['deviceFingerprint']}",
        )
        self.save()
        return row

    def transfer_license(self, license_id: str, new_device_fingerprint: str, reason: str = "") -> dict[str, Any]:
        row = self._find_license(license_id)
        if row["status"] == "Revoked":
            raise VaultError("لا يمكن نقل ترخيص ملغى نهائياً.")
        new_fp = new_device_fingerprint.strip()
        if len(new_fp) < 6:
            raise VaultError("بصمة الجهاز الجديد غير صالحة (6 أحرف على الأقل).")
        old_fp = str(row["deviceFingerprint"])
        if new_fp == old_fp:
            raise VaultError("بصمة الجهاز الجديد مطابقة للبصمة الحالية. استخدم إعادة الإصدار بدلاً من النقل.")
        now = utc_now_iso()
        _, raw_token = sign_license_payload(
            self.data["keys"]["privatePem"],
            license_id=row["licenseId"],
            customer_name=row["customerName"],
            edition=row["edition"],
            device_fingerprint=new_fp,
            maximum_supported_version=row["maximumSupportedVersion"],
            issued_at=now,
        )
        row.setdefault("deviceHistory", []).insert(
            0,
            {
                "fromDevice": old_fp,
                "toDevice": new_fp,
                "transferredAt": now,
                "reason": reason.strip(),
            },
        )
        row["deviceFingerprint"] = new_fp
        row["status"] = "Active"
        row["issuedAt"] = now
        row["updatedAt"] = now
        row["rawToken"] = raw_token
        self._append_event(
            "TRANSFER",
            license_id,
            f"نقل الترخيص من {old_fp} إلى {new_fp}" + (f" — {reason.strip()}" if reason.strip() else ""),
        )
        self.save()
        return row

    def set_license_status(self, license_id: str, next_status: str, note: str = "") -> dict[str, Any]:
        if next_status not in VALID_STATUSES:
            raise VaultError("الحالة المطلوبة غير صالحة.")
        row = self._find_license(license_id)
        old_status = row["status"]
        row["status"] = next_status
        row["updatedAt"] = utc_now_iso()
        action = {"Active": "RESUME", "Suspended": "SUSPEND", "Revoked": "REVOKE"}[next_status]
        self._append_event(
            action,
            license_id,
            f"تغيير الحالة من {old_status} إلى {next_status}" + (f" — {note.strip()}" if note.strip() else ""),
        )
        self.save()
        return row

    def filter_licenses(
        self,
        query: str = "",
        status: str = "ALL",
        edition: str = "ALL",
    ) -> list[dict[str, Any]]:
        q = query.strip().lower()
        result: list[dict[str, Any]] = []
        for row in self.data.get("licenses", []):
            if status != "ALL" and row.get("status") != status:
                continue
            if edition != "ALL" and row.get("edition") != edition:
                continue
            if q:
                haystack = " ".join(
                    [
                        str(row.get("licenseId", "")),
                        str(row.get("customerName", "")),
                        str(row.get("deviceFingerprint", "")),
                        str(row.get("notes", "")),
                    ]
                ).lower()
                if q not in haystack:
                    continue
            result.append(row)
        return result

    def verify_token(self, raw_or_axlic: str, expected_fp: str | None = None) -> dict[str, Any]:
        return verify_ax1_token(raw_or_axlic, self.public_key_pem, expected_device_fingerprint=expected_fp)

    def export_registry_csv(self, output_path: Path) -> Path:
        headers = [
            "رقم الترخيص",
            "العميل",
            "الباقة",
            "بصمة الجهاز",
            "أقصى إصدار",
            "الحالة",
            "تاريخ الإصدار",
            "آخر تحديث",
            "مرات النقل",
            "ملاحظات",
        ]
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(headers)
        for row in self.data.get("licenses", []):
            writer.writerow(
                [
                    row.get("licenseId", ""),
                    row.get("customerName", ""),
                    row.get("edition", ""),
                    row.get("deviceFingerprint", ""),
                    row.get("maximumSupportedVersion", ""),
                    row.get("status", ""),
                    row.get("issuedAt", ""),
                    row.get("updatedAt", ""),
                    len(row.get("deviceHistory", [])),
                    row.get("notes", ""),
                ]
            )
        # UTF-8 BOM for proper Arabic rendering in Excel
        target = output_path.resolve()
        atomic_write_bytes(target, ("\ufeff" + buf.getvalue()).encode("utf-8"), restricted=False)
        return target

    def export_registry_json(self, output_path: Path) -> Path:
        """Export customer/license registry WITHOUT ever including the private signing key."""
        safe_export = {
            "format": "AXION_LICENSE_REGISTRY_EXPORT_V1",
            "exportedAt": utc_now_iso(),
            "publicKeyFingerprintSha256": self.public_fingerprint,
            "publicKeyPem": self.public_key_pem,
            "licenses": self.licenses,
            "events": self.events,
        }
        target = output_path.resolve()
        atomic_write_bytes(
            target,
            json.dumps(safe_export, ensure_ascii=False, indent=2).encode("utf-8"),
            restricted=False,
        )
        return target

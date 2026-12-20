#!/usr/bin/env python3
"""Unit tests for tools/axion_keygen/vault_core.py."""

import base64
import json
import sys
import tempfile
import unittest
from pathlib import Path

KEYGEN_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(KEYGEN_DIR))

import vault_core  # noqa: E402


class TestAxionOwnerVault(unittest.TestCase):
    def test_create_unlock_lockout_and_tamper_detection(self) -> None:
        with tempfile.TemporaryDirectory(prefix="axion-vault-ut-") as tmp:
            vpath = Path(tmp) / vault_core.DEFAULT_VAULT_FILENAME
            vault = vault_core.AxionOwnerVault.create_new(
                vpath,
                "OwnerStrong!Pass#2026",
                iterations=20_000,
            )
            self.assertTrue(vpath.exists())
            pub_fp = vault.public_fingerprint
            vault.wipe_memory()

            # Unlocking with correct password succeeds
            reopened = vault_core.AxionOwnerVault.unlock(vpath, "OwnerStrong!Pass#2026")
            self.assertEqual(reopened.public_fingerprint, pub_fp)
            reopened.wipe_memory()

            # Wrong password triggers failure count and lockout on 5th attempt
            for _ in range(vault_core.MAX_FAILED_ATTEMPTS - 1):
                with self.assertRaises(vault_core.VaultAuthError):
                    vault_core.AxionOwnerVault.unlock(vpath, "WrongPass123")
            with self.assertRaises(vault_core.VaultLockedError):
                vault_core.AxionOwnerVault.unlock(vpath, "WrongPass123")
            self.assertGreater(vault_core.AxionOwnerVault.check_lockout(vpath), 0)

            # Clear lock state and verify ciphertext tampering is rejected
            (Path(tmp) / vault_core.DEFAULT_LOCK_STATE_FILENAME).unlink(missing_ok=True)
            envelope = json.loads(vpath.read_text(encoding="utf-8"))
            raw_ct = bytearray(base64.b64decode(envelope["ciphertext"]))
            raw_ct[0] ^= 0xFF
            envelope["ciphertext"] = base64.b64encode(bytes(raw_ct)).decode("ascii")
            vpath.write_text(json.dumps(envelope), encoding="utf-8")
            with self.assertRaises(vault_core.VaultAuthError):
                vault_core.AxionOwnerVault.unlock(vpath, "OwnerStrong!Pass#2026")

    def test_issue_reissue_transfer_status_verify_and_exports(self) -> None:
        with tempfile.TemporaryDirectory(prefix="axion-vault-lc-") as tmp:
            vpath = Path(tmp) / vault_core.DEFAULT_VAULT_FILENAME
            vault = vault_core.AxionOwnerVault.create_new(vpath, "MyVault#Pass2026", iterations=20_000)

            # Public key export must never contain private key
            pub_file = vault.export_public_key_file()
            pub_text = pub_file.read_text(encoding="utf-8")
            self.assertIn("BEGIN PUBLIC KEY", pub_text)
            self.assertNotIn("PRIVATE KEY", pub_text)

            # Reject private key pasted where public key is required
            with self.assertRaises(vault_core.VaultError):
                vault_core.validate_public_key_pem(vault.data["keys"]["privatePem"])

            # AXREQ1 decoding
            req_b64 = base64.b64encode(
                json.dumps({"fp": "AX-DEV-ABC12345", "company": "مؤسسة الأفق", "appVersion": "1.0.0"}).encode("utf-8")
            ).decode("ascii")
            parsed_req = vault_core.parse_axreq_code(f"AXREQ1.{req_b64}")
            self.assertEqual(parsed_req["fp"], "AX-DEV-ABC12345")
            self.assertEqual(parsed_req["company"], "مؤسسة الأفق")

            # Issue license
            rec = vault.issue_license(
                customer_name="مؤسسة الأفق",
                edition="Enterprise",
                device_fingerprint="AX-DEV-ABC12345",
                maximum_supported_version="1.9.9",
                notes="عقد 101",
            )
            self.assertTrue(rec["rawToken"].startswith("AX1."))

            # Offline verify passes for matching device, fails for another device
            axlic_text = vault_core.build_axlic_content(rec["licenseId"], rec["rawToken"])
            ok = vault_core.verify_ax1_token(axlic_text, pub_text, "AX-DEV-ABC12345")
            self.assertTrue(ok["valid"])
            self.assertEqual(ok["payload"]["maximumSupportedVersion"], "1.9.9")

            wrong_dev = vault_core.verify_ax1_token(axlic_text, pub_text, "AX-DEV-OTHER999")
            self.assertFalse(wrong_dev["valid"])

            # Tampered token rejected
            p0, p1, p2 = rec["rawToken"].split(".")
            tampered_p1 = p1[:-2] + ("AA" if not p1.endswith("AA") else "BB")
            self.assertFalse(vault_core.verify_ax1_token(f"{p0}.{tampered_p1}.{p2}", pub_text)["valid"])

            # Transfer archives old fingerprint & signs new device
            transferred = vault.transfer_license(rec["licenseId"], "AX-DEV-NEW98765", "استبدال جهاز")
            self.assertEqual(transferred["deviceFingerprint"], "AX-DEV-NEW98765")
            self.assertEqual(len(transferred["deviceHistory"]), 1)
            self.assertEqual(transferred["deviceHistory"][0]["fromDevice"], "AX-DEV-ABC12345")
            self.assertTrue(vault_core.verify_ax1_token(transferred["rawToken"], pub_text, "AX-DEV-NEW98765")["valid"])
            self.assertFalse(vault_core.verify_ax1_token(transferred["rawToken"], pub_text, "AX-DEV-ABC12345")["valid"])

            # Suspend & Resume & Revoke
            vault.set_license_status(rec["licenseId"], "Suspended")
            self.assertEqual(len(vault.filter_licenses(status="Suspended")), 1)
            vault.set_license_status(rec["licenseId"], "Active")
            vault.reissue_license(rec["licenseId"])
            vault.set_license_status(rec["licenseId"], "Revoked")
            with self.assertRaises(vault_core.VaultError):
                vault.transfer_license(rec["licenseId"], "AX-DEV-ZZZ00011")

            # Change password & reopen
            vault.change_password("MyVault#Pass2026", "NewStrong#Pass2027")
            csv_path = vault.export_registry_csv(Path(tmp) / "reg.csv")
            json_path = vault.export_registry_json(Path(tmp) / "reg.json")
            self.assertIn("مؤسسة الأفق", csv_path.read_text(encoding="utf-8-sig"))
            json_text = json_path.read_text(encoding="utf-8")
            self.assertNotIn("PRIVATE KEY", json_text)
            vault.wipe_memory()

            with self.assertRaises(vault_core.VaultAuthError):
                vault_core.AxionOwnerVault.unlock(vpath, "MyVault#Pass2026")
            reopened = vault_core.AxionOwnerVault.unlock(vpath, "NewStrong#Pass2027")
            self.assertEqual(len(reopened.licenses), 1)

    def test_import_existing_private_key_and_p1363_roundtrip(self) -> None:
        priv_pem, pub_pem = vault_core.generate_ecdsa_p256_pair()
        with tempfile.TemporaryDirectory(prefix="axion-vault-imp-") as tmp:
            vpath = Path(tmp) / vault_core.DEFAULT_VAULT_FILENAME
            vault = vault_core.AxionOwnerVault.create_new(
                vpath,
                "ImportVault#2026",
                import_private_pem=priv_pem,
                iterations=20_000,
            )
            self.assertEqual(
                vault_core.public_key_fingerprint_sha256(vault.public_key_pem),
                vault_core.public_key_fingerprint_sha256(pub_pem),
            )
            sig = vault_core.sign_ecdsa_p256_p1363(priv_pem, b"axion-interop-test")
            self.assertEqual(len(sig), 64)
            self.assertTrue(vault_core.verify_ecdsa_p256_p1363(pub_pem, b"axion-interop-test", sig))
            self.assertFalse(vault_core.verify_ecdsa_p256_p1363(pub_pem, b"axion-interop-tampered", sig))


if __name__ == "__main__":
    unittest.main()

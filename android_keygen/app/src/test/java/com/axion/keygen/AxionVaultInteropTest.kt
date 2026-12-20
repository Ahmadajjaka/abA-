package com.axion.keygen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.Base64

class AxionVaultInteropTest {
    @get:Rule
    val tmp = TemporaryFolder()

    @Test
    fun createUnlockIssueTransferStatusAndChangePassword() {
        val vaultFile = File(tmp.root, AxionCrypto.DEFAULT_VAULT_FILENAME)
        val initialPassword = "Owner-Strong-Pass#2026"
        val vault = AxionCrypto.AxionOwnerVault.createNew(vaultFile, initialPassword, iterations = 10_000)

        val rec = vault.issueLicense(
            customerName = "شركة النور للتجارة",
            edition = "Commercial",
            deviceFingerprint = "AX-DEV-ANDROID01",
            maximumSupportedVersion = "1.9.9",
            notes = "نسخة تجريبية",
        )
        assertTrue(rec.rawToken.startsWith("AX1."))

        val okVerify = vault.verifyToken(rec.rawToken, "AX-DEV-ANDROID01")
        assertTrue(okVerify.valid)
        assertEquals("Commercial", okVerify.edition)
        assertEquals(rec.licenseId, okVerify.licenseId)

        val wrongDevice = vault.verifyToken(rec.rawToken, "AX-DEV-WRONG9999")
        assertFalse(wrongDevice.valid)

        val axlicJson = AxionCrypto.buildAxlicContent(rec.licenseId, rec.rawToken)
        assertTrue(vault.verifyToken(axlicJson, "AX-DEV-ANDROID01").valid)

        val tampered = rec.rawToken.dropLast(2) + if (rec.rawToken.endsWith("AA")) "BB" else "AA"
        assertFalse(vault.verifyToken(tampered, "AX-DEV-ANDROID01").valid)

        val transferred = vault.transferLicense(rec.licenseId, "AX-DEV-NEWHOST99", "تبديل جهاز")
        assertEquals("AX-DEV-NEWHOST99", transferred.deviceFingerprint)
        assertEquals(1, transferred.deviceHistory.size)
        assertTrue(vault.verifyToken(transferred.rawToken, "AX-DEV-NEWHOST99").valid)

        val suspended = vault.setLicenseStatus(rec.licenseId, "Suspended", "اختبار")
        assertEquals("Suspended", suspended.status)

        val nextPassword = "New-Owner-Pass#2027"
        vault.changePassword(initialPassword, nextPassword)
        vault.wipeMemory()

        val reopened = AxionCrypto.AxionOwnerVault.unlock(vaultFile, nextPassword)
        assertEquals(1, reopened.licenses.size)
        assertEquals(transferred.deviceFingerprint, reopened.licenses.first().deviceFingerprint)
        assertTrue(reopened.verifyToken(transferred.rawToken, "AX-DEV-NEWHOST99").valid)
        reopened.wipeMemory()
    }

    @Test
    fun parseAxReqAndRejectPrivateKeyAsPublic() {
        val rawJson = """{"fp":"AX-DEV-REQ8888","company":"متجر الخليج","appVersion":"1.2.0","ts":"2026-12-19T12:00:00Z"}"""
        val code = "AXREQ1." + Base64.getEncoder().encodeToString(rawJson.toByteArray(StandardCharsets.UTF_8))
        val parsed = AxionCrypto.parseAxReqCode(code)
        assertEquals("AX-DEV-REQ8888", parsed.fp)
        assertEquals("متجر الخليج", parsed.company)

        val (privPem, pubPem) = AxionCrypto.generateEcdsaP256Pair()
        val fp = AxionCrypto.publicKeyFingerprintSha256(pubPem)
        assertEquals(64, fp.length)

        var rejectedPrivate = false
        try {
            AxionCrypto.validatePublicKeyPem(privPem)
        } catch (_: VaultException) {
            rejectedPrivate = true
        }
        assertTrue("Private key must be rejected as public key", rejectedPrivate)
    }

    @Test
    fun lockoutAfterFiveWrongPasswordsAndCanonicalAadMatches() {
        val vaultFile = File(tmp.root, AxionCrypto.DEFAULT_VAULT_FILENAME)
        val created = AxionCrypto.AxionOwnerVault.createNew(vaultFile, "Correct#Pass99", iterations = 10_000)
        created.wipeMemory()

        repeat(AxionCrypto.MAX_FAILED_ATTEMPTS - 1) {
            var threwAuth = false
            try {
                AxionCrypto.AxionOwnerVault.unlock(vaultFile, "Wrong#Pass")
            } catch (_: VaultAuthException) {
                threwAuth = true
            }
            assertTrue(threwAuth)
        }

        var lockedOut = false
        try {
            AxionCrypto.AxionOwnerVault.unlock(vaultFile, "Wrong#Pass")
        } catch (_: VaultLockedException) {
            lockedOut = true
        }
        assertTrue(lockedOut)
        assertTrue(AxionCrypto.readLockoutRemainingSeconds(vaultFile) > 0)

        val aad = String(
            AxionCrypto.canonicalAad("AES-256-GCM", 310000, "AAAA"),
            StandardCharsets.UTF_8,
        )
        assertEquals(
            """{"cipher":"AES-256-GCM","format":"AXION_OWNER_VAULT_V1","kdf":{"iterations":310000,"name":"PBKDF2-HMAC-SHA256","salt":"AAAA"}}""",
            aad,
        )
    }

    @Test
    fun pythonWindowsVaultBidirectionalInterop() {
        val fixtureDirProp = System.getProperty("axion.fixture.dir")
            ?: System.getenv("AXION_FIXTURE_DIR")
        if (fixtureDirProp.isNullOrBlank()) {
            return
        }
        val dir = File(fixtureDirProp)
        val pythonVaultFile = File(dir, "axion_owner_vault.enc")
        val pythonToken = File(dir, "python_token.txt").readText(StandardCharsets.UTF_8).trim()
        val pythonPubPem = File(dir, "axion_public_key.pem").readText(StandardCharsets.UTF_8)
        val pythonAxReq = File(dir, "python_axreq.txt").readText(StandardCharsets.UTF_8).trim()
        val password = File(dir, "password.txt").readText(StandardCharsets.UTF_8).trim()

        // Unlock vault written by Python tools/axion_keygen/vault_core.py
        val vault = AxionCrypto.AxionOwnerVault.unlock(pythonVaultFile, password)
        assertEquals(
            AxionCrypto.publicKeyFingerprintSha256(pythonPubPem),
            vault.publicFingerprint,
        )

        // Verify token issued by Python
        val pyCheck = vault.verifyToken(pythonToken, "AX-DEV-PYFIX1234")
        assertTrue("Android must verify Python AX1 token", pyCheck.valid)
        assertFalse(vault.verifyToken(pythonToken, "AX-DEV-OTHER0000").valid)

        // Decode AXREQ1 fixture
        val req = AxionCrypto.parseAxReqCode(pythonAxReq)
        assertEquals("AX-DEV-REQ9999", req.fp)

        // Issue a new license on Android, save into separate output vault for Python + Node verification
        val copyFile = File(dir, "android_updated_vault.enc")
        pythonVaultFile.copyTo(copyFile, overwrite = true)
        vault.wipeMemory()

        val androidVault = AxionCrypto.AxionOwnerVault.unlock(copyFile, password)
        val androidRec = androidVault.issueLicense(
            customerName = "عميل اختبار التوافق",
            edition = "Enterprise",
            deviceFingerprint = req.fp,
            maximumSupportedVersion = "2.0.0",
            notes = "Issued by Android JUnit",
        )
        assertNotEquals(pythonToken, androidRec.rawToken)
        assertTrue(androidVault.verifyToken(androidRec.rawToken, req.fp).valid)
        File(dir, "android_issued_token.txt").writeText(androidRec.rawToken, StandardCharsets.UTF_8)
        androidVault.wipeMemory()
    }
}

package com.axion.keygen

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.math.BigInteger
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.time.Instant
import java.time.Year
import java.time.ZoneOffset
import java.util.Base64
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

open class VaultException(message: String) : RuntimeException(message)
class VaultLockedException(message: String) : VaultException(message)
class VaultAuthException(message: String) : VaultException(message)

data class AxReqInfo(
    val fp: String,
    val company: String,
    val appVersion: String,
    val ts: String,
)

data class DeviceHistoryEntry(
    val previousDeviceFingerprint: String,
    val replacedAt: String,
    val reason: String,
)

data class LicenseRecord(
    val licenseId: String,
    val customerName: String,
    val edition: String,
    val deviceFingerprint: String,
    val maximumSupportedVersion: String,
    val status: String,
    val issuedAt: String,
    val updatedAt: String,
    val rawToken: String,
    val notes: String,
    val deviceHistory: List<DeviceHistoryEntry>,
)

data class VaultEvent(
    val id: String,
    val timestamp: String,
    val action: String,
    val targetId: String,
    val details: String,
)

data class VerifyResult(
    val valid: Boolean,
    val reason: String = "",
    val rawToken: String = "",
    val licenseId: String = "",
    val customerName: String = "",
    val edition: String = "",
    val deviceFingerprint: String = "",
    val maximumSupportedVersion: String = "",
    val issuedAt: String = "",
    val enabledModules: List<String> = emptyList(),
)

object AxionCrypto {
    const val VAULT_FORMAT = "AXION_OWNER_VAULT_V1"
    const val DEFAULT_VAULT_FILENAME = "axion_owner_vault.enc"
    const val DEFAULT_PUBLIC_KEY_FILENAME = "axion_public_key.pem"
    const val DEFAULT_LOCK_STATE_FILENAME = "axion_vault.lock"
    const val DEFAULT_PBKDF2_ITERATIONS = 310_000
    const val MAX_FAILED_ATTEMPTS = 5
    const val LOCKOUT_SECONDS = 300L

    private val secureRandom = SecureRandom()

    val EDITION_MODULES: Map<String, List<String>> = linkedMapOf(
        "Starter" to listOf("dashboard", "products", "inventory", "sales", "partners", "settings"),
        "Commercial" to listOf(
            "dashboard", "products", "inventory", "sales",
            "purchases", "partners", "reports", "settings",
        ),
        "Enterprise" to listOf(
            "dashboard", "products", "inventory", "sales",
            "purchases", "partners", "accounting", "reports", "settings",
        ),
    )

    val VALID_STATUSES = setOf("Active", "Suspended", "Revoked")

    fun utcNowIso(): String {
        val now = Instant.now().atOffset(ZoneOffset.UTC)
        return now.toInstant().toString().substringBefore('.').removeSuffix("Z") + "Z"
    }

    fun randomHex(byteCount: Int): String {
        val buf = ByteArray(byteCount)
        secureRandom.nextBytes(buf)
        return buf.joinToString("") { "%02X".format(it) }
    }

    fun b64UrlEncode(bytes: ByteArray): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    fun b64UrlDecode(text: String): ByteArray {
        val cleaned = text.trim()
        val padded = when (cleaned.length % 4) {
            2 -> "$cleaned=="
            3 -> "$cleaned="
            else -> cleaned
        }
        return Base64.getUrlDecoder().decode(padded)
    }

    fun wrapPem(label: String, der: ByteArray): String {
        val b64 = Base64.getEncoder().encodeToString(der)
        val lines = b64.chunked(64).joinToString("\n")
        return "-----BEGIN $label-----\n$lines\n-----END $label-----\n"
    }

    fun unwrapPem(pemText: String): ByteArray {
        val stripped = pemText
            .replace(Regex("-----[^-]+-----"), "")
            .replace(Regex("\\s+"), "")
        if (stripped.isEmpty()) {
            throw VaultException("محتوى ملف المفتاح فارغ أو غير صالح.")
        }
        return try {
            Base64.getDecoder().decode(stripped)
        } catch (exc: IllegalArgumentException) {
            throw VaultException("تعذر قراءة صيغة Base64 للمفتاح.")
        }
    }

    fun generateEcdsaP256Pair(): Pair<String, String> {
        val gen = KeyPairGenerator.getInstance("EC")
        gen.initialize(ECGenParameterSpec("secp256r1"), secureRandom)
        val pair = gen.generateKeyPair()
        val privPem = wrapPem("PRIVATE KEY", pair.private.encoded)
        val pubPem = wrapPem("PUBLIC KEY", pair.public.encoded)
        return privPem to pubPem
    }

    fun parsePrivateKey(privatePem: String): PrivateKey {
        val trimmed = privatePem.trim()
        if (!trimmed.contains("-----BEGIN PRIVATE KEY-----") ||
            !trimmed.contains("-----END PRIVATE KEY-----")
        ) {
            throw VaultException("المفتاح الخاص يجب أن يكون بصيغة PKCS#8 (BEGIN PRIVATE KEY).")
        }
        val der = unwrapPem(trimmed)
        return try {
            KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(der))
        } catch (exc: Exception) {
            throw VaultException("تعذر قراءة المفتاح الخاص ECDSA P-256.")
        }
    }

    fun validatePublicKeyPem(publicPem: String): String {
        val cleaned = publicPem.trim()
        if (cleaned.isEmpty()) {
            throw VaultException("يرجى إدخال المفتاح العام بصيغة PEM.")
        }
        if (Regex("PRIVATE\\s+KEY", RegexOption.IGNORE_CASE).containsMatchIn(cleaned)) {
            throw VaultException("خطأ أمني: لا يُسمح بإدخال المفتاح الخاص في خانة المفتاح العام.")
        }
        if (!cleaned.contains("-----BEGIN PUBLIC KEY-----") ||
            !cleaned.contains("-----END PUBLIC KEY-----")
        ) {
            throw VaultException("المفتاح العام يجب أن يكون بصيغة SPKI (BEGIN PUBLIC KEY).")
        }
        // Parse to confirm valid ECDSA P-256 key
        parsePublicKey(cleaned)
        return "$cleaned\n"
    }

    fun parsePublicKey(publicPem: String): PublicKey {
        val der = unwrapPem(publicPem)
        return try {
            KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(der))
        } catch (exc: Exception) {
            throw VaultException("تعذر قراءة المفتاح العام ECDSA P-256.")
        }
    }

    fun publicKeyFingerprintSha256(publicPem: String): String {
        val normalized = validatePublicKeyPem(publicPem)
        val der = unwrapPem(normalized)
        val digest = MessageDigest.getInstance("SHA-256").digest(der)
        return digest.joinToString("") { "%02X".format(it) }
    }

    private fun readDerLength(buf: ByteArray, start: Int): Pair<Int, Int> {
        if (start >= buf.size) throw VaultException("توقيع DER غير مكتمل.")
        val first = buf[start].toInt() and 0xFF
        if (first < 0x80) return first to (start + 1)
        val count = first and 0x7F
        if (count == 0 || start + 1 + count > buf.size) {
            throw VaultException("طول توقيع DER غير صالح.")
        }
        var len = 0
        for (i in 0 until count) {
            len = (len shl 8) or (buf[start + 1 + i].toInt() and 0xFF)
        }
        return len to (start + 1 + count)
    }

    private fun encodeDerLength(len: Int): ByteArray {
        if (len < 0x80) return byteArrayOf(len.toByte())
        val bytes = mutableListOf<Byte>()
        var rem = len
        while (rem > 0) {
            bytes.add(0, (rem and 0xFF).toByte())
            rem = rem ushr 8
        }
        return byteArrayOf((0x80 or bytes.size).toByte()) + bytes.toByteArray()
    }

    private fun toFixedBytes(value: BigInteger, size: Int): ByteArray {
        val raw = value.toByteArray()
        return when {
            raw.size == size -> raw
            raw.size > size -> raw.copyOfRange(raw.size - size, raw.size)
            else -> ByteArray(size - raw.size) + raw
        }
    }

    fun derToP1363(derSig: ByteArray, coordSize: Int = 32): ByteArray {
        if (derSig.isEmpty() || (derSig[0].toInt() and 0xFF) != 0x30) {
            throw VaultException("بنية التوقيع DER غير صالحة.")
        }
        val (seqLen, bodyStart) = readDerLength(derSig, 1)
        val bodyEnd = bodyStart + seqLen
        if (bodyEnd > derSig.size) throw VaultException("طول التوقيع DER غير متطابق.")

        var pos = bodyStart
        if (pos >= bodyEnd || (derSig[pos].toInt() and 0xFF) != 0x02) {
            throw VaultException("قيمة r في التوقيع غير صالحة.")
        }
        val (rLen, rPos) = readDerLength(derSig, pos + 1)
        val r = BigInteger(1, derSig.copyOfRange(rPos, rPos + rLen))
        pos = rPos + rLen

        if (pos >= bodyEnd || (derSig[pos].toInt() and 0xFF) != 0x02) {
            throw VaultException("قيمة s في التوقيع غير صالحة.")
        }
        val (sLen, sPos) = readDerLength(derSig, pos + 1)
        val s = BigInteger(1, derSig.copyOfRange(sPos, sPos + sLen))
        pos = sPos + sLen

        if (pos != bodyEnd) throw VaultException("طول التوقيع DER غير متطابق.")
        return toFixedBytes(r, coordSize) + toFixedBytes(s, coordSize)
    }

    fun p1363ToDer(rawSig: ByteArray, coordSize: Int = 32): ByteArray {
        if (rawSig.size != coordSize * 2) {
            throw VaultException("طول التوقيع الرقمي غير صالح.")
        }
        val r = BigInteger(1, rawSig.copyOfRange(0, coordSize))
        val s = BigInteger(1, rawSig.copyOfRange(coordSize, coordSize * 2))

        fun derInt(v: BigInteger): ByteArray {
            val raw = v.toByteArray() // BigInteger already adds leading 0x00 if MSB is set
            return byteArrayOf(0x02) + encodeDerLength(raw.size) + raw
        }

        val body = derInt(r) + derInt(s)
        return byteArrayOf(0x30) + encodeDerLength(body.size) + body
    }

    fun signP1363(privatePem: String, message: ByteArray): ByteArray {
        val privKey = parsePrivateKey(privatePem)
        val sig = Signature.getInstance("SHA256withECDSA")
        sig.initSign(privKey, secureRandom)
        sig.update(message)
        return derToP1363(sig.sign())
    }

    fun verifyP1363(publicPem: String, message: ByteArray, rawSig: ByteArray): Boolean {
        return try {
            if (rawSig.size != 64) return false
            val pubKey = parsePublicKey(publicPem)
            val der = p1363ToDer(rawSig)
            val sig = Signature.getInstance("SHA256withECDSA")
            sig.initVerify(pubKey)
            sig.update(message)
            sig.verify(der)
        } catch (_: Exception) {
            false
        }
    }

    fun deriveKeyPbkdf2(password: CharArray, salt: ByteArray, iterations: Int): ByteArray {
        if (password.isEmpty()) throw VaultException("كلمة مرور المالك مطلوبة.")
        val spec = PBEKeySpec(password, salt, iterations, 256)
        return try {
            SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
        }
    }

    fun canonicalAad(cipher: String, iterations: Int, saltB64: String): ByteArray {
        val json = "{\"cipher\":\"$cipher\",\"format\":\"$VAULT_FORMAT\"," +
            "\"kdf\":{\"iterations\":$iterations,\"name\":\"PBKDF2-HMAC-SHA256\",\"salt\":\"$saltB64\"}}"
        return json.toByteArray(StandardCharsets.UTF_8)
    }

    private fun hmacSha256(key: ByteArray, data: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        return mac.doFinal(data)
    }

    fun encryptAes256Gcm(
        key: ByteArray,
        nonce: ByteArray,
        plaintext: ByteArray,
        aad: ByteArray,
    ): Pair<ByteArray, ByteArray> {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(aad)
        val sealed = cipher.doFinal(plaintext)
        val ct = sealed.copyOfRange(0, sealed.size - 16)
        val tag = sealed.copyOfRange(sealed.size - 16, sealed.size)
        return ct to tag
    }

    fun decryptPayload(
        cipherName: String,
        key: ByteArray,
        nonce: ByteArray,
        ciphertext: ByteArray,
        tag: ByteArray,
        aad: ByteArray,
    ): ByteArray {
        if (cipherName == "AES-256-GCM") {
            return try {
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
                cipher.updateAAD(aad)
                cipher.doFinal(ciphertext + tag)
            } catch (exc: AEADBadTagException) {
                throw VaultAuthException("كلمة مرور المالك غير صحيحة أو تم العبث بملف الخزنة.")
            } catch (exc: Exception) {
                throw VaultAuthException("كلمة مرور المالك غير صحيحة أو تم العبث بملف الخزنة.")
            }
        }
        if (cipherName == "AES-256-CTR-HMAC-SHA256") {
            val encKey = hmacSha256(key, "axion-vault-enc-v1".toByteArray(StandardCharsets.UTF_8))
            val macKey = hmacSha256(key, "axion-vault-mac-v1".toByteArray(StandardCharsets.UTF_8))
            val expectedTag = hmacSha256(macKey, aad + nonce + ciphertext)
            if (!MessageDigest.isEqual(tag, expectedTag)) {
                throw VaultAuthException("كلمة مرور المالك غير صحيحة أو تم العبث بملف الخزنة.")
            }
            val iv16 = nonce + byteArrayOf(0, 0, 0, 1)
            val cipher = Cipher.getInstance("AES/CTR/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(encKey, "AES"), IvParameterSpec(iv16))
            return cipher.doFinal(ciphertext)
        }
        throw VaultException("خوارزمية التشفير غير مدعومة: $cipherName")
    }

    fun parseAxReqCode(text: String): AxReqInfo {
        val cleaned = text.trim()
        if (!cleaned.startsWith("AXREQ1.")) {
            throw VaultException("كود طلب التفعيل يجب أن يبدأ بـ AXREQ1.")
        }
        val b64Part = cleaned.substringAfter("AXREQ1.").trim()
        val obj = try {
            val decoded = try {
                Base64.getDecoder().decode(b64Part)
            } catch (_: IllegalArgumentException) {
                b64UrlDecode(b64Part)
            }
            JSONObject(String(decoded, StandardCharsets.UTF_8))
        } catch (_: Exception) {
            throw VaultException("تعذر قراءة كود طلب التفعيل AXREQ1.")
        }
        val fp = obj.optString("fp", "").trim()
        if (fp.isEmpty()) {
            throw VaultException("كود طلب التفعيل لا يحتوي على بصمة الجهاز.")
        }
        return AxReqInfo(
            fp = fp,
            company = obj.optString("company", "").trim(),
            appVersion = obj.optString("appVersion", "").trim(),
            ts = obj.optString("ts", "").trim(),
        )
    }

    fun extractRawToken(text: String): String {
        val cleaned = text.trim()
        if (cleaned.startsWith("AX1.")) return cleaned
        try {
            val obj = JSONObject(cleaned)
            val tok = obj.optString("rawToken", "").ifBlank { obj.optString("token", "") }
            if (tok.isNotBlank()) return tok.trim()
        } catch (_: Exception) {
            // Treat as raw string
        }
        return cleaned
    }

    fun buildAxlicContent(licenseId: String, rawToken: String): String {
        return JSONObject()
            .put("format", "AXION_LICENSE_V1")
            .put("licenseId", licenseId)
            .put("rawToken", rawToken)
            .put("exportedAt", utcNowIso())
            .toString(2)
    }

    fun signLicensePayload(
        privatePem: String,
        licenseId: String,
        customerName: String,
        edition: String,
        deviceFingerprint: String,
        maximumSupportedVersion: String,
        issuedAt: String = utcNowIso(),
    ): Pair<JSONObject, String> {
        val modules = EDITION_MODULES[edition]
            ?: throw VaultException("الباقة غير صالحة (Starter / Commercial / Enterprise).")
        val cleanCustomer = customerName.trim()
        val cleanFp = deviceFingerprint.trim()
        val cleanVer = maximumSupportedVersion.trim().ifEmpty { "1.9.9" }
        if (cleanCustomer.isEmpty()) throw VaultException("اسم العميل أو المنشأة مطلوب.")
        if (cleanFp.length < 6) throw VaultException("بصمة الجهاز غير صالحة (6 أحرف على الأقل).")

        val payload = JSONObject()
            .put("licenseId", licenseId)
            .put("customerName", cleanCustomer)
            .put("edition", edition)
            .put("deviceFingerprint", cleanFp)
            .put("issuedAt", issuedAt)
            .put("perpetual", true)
            .put("maxDevices", 1)
            .put("maximumSupportedVersion", cleanVer)
            .put("maxVersion", cleanVer)
            .put("enabledModules", JSONArray(modules))

        val payloadB64 = b64UrlEncode(payload.toString().toByteArray(StandardCharsets.UTF_8))
        val sigBytes = signP1363(privatePem, payloadB64.toByteArray(StandardCharsets.UTF_8))
        val sigB64 = b64UrlEncode(sigBytes)
        return payload to "AX1.$payloadB64.$sigB64"
    }

    fun verifyAx1Token(
        rawOrAxlic: String,
        publicPem: String,
        expectedDeviceFingerprint: String? = null,
    ): VerifyResult {
        val normalizedPub = validatePublicKeyPem(publicPem)
        val rawToken = extractRawToken(rawOrAxlic)
        if (!rawToken.startsWith("AX1.")) {
            return VerifyResult(false, "صيغة الترخيص غير صالحة (يجب أن يبدأ الرمز بـ AX1.).")
        }
        val parts = rawToken.split(".")
        if (parts.size != 3) {
            return VerifyResult(false, "بنية ملف الترخيص ناقصة أو تالفة.")
        }
        val sigBytes = try {
            b64UrlDecode(parts[2])
        } catch (_: Exception) {
            return VerifyResult(false, "تعذر فك تشفير التوقيع الرقمي.")
        }
        if (!verifyP1363(normalizedPub, parts[1].toByteArray(StandardCharsets.UTF_8), sigBytes)) {
            return VerifyResult(false, "فشل التحقق من التوقيع الرقمي ECDSA P-256 (معدّل أو غير مطابق للمفتاح العام).")
        }
        val payload = try {
            JSONObject(String(b64UrlDecode(parts[1]), StandardCharsets.UTF_8))
        } catch (_: Exception) {
            return VerifyResult(false, "تعذر قراءة بيانات الترخيص.")
        }
        val licId = payload.optString("licenseId", "")
        val cust = payload.optString("customerName", "")
        val fp = payload.optString("deviceFingerprint", "")
        if (licId.isBlank() || cust.isBlank() || fp.isBlank()) {
            return VerifyResult(false, "بيانات الترخيص ناقصة أو تالفة.")
        }
        if (!payload.optBoolean("perpetual", false) || payload.optInt("maxDevices", 0) != 1) {
            return VerifyResult(false, "نموذج الترخيص غير معتمد للترخيص الدائم لجهاز واحد.")
        }
        val expected = expectedDeviceFingerprint?.trim().orEmpty()
        if (expected.isNotEmpty() && fp != expected) {
            return VerifyResult(
                valid = false,
                reason = "الترخيص مرتبط بجهاز آخر ($fp ≠ $expected).",
                rawToken = rawToken,
                licenseId = licId,
                customerName = cust,
                edition = payload.optString("edition", ""),
                deviceFingerprint = fp,
            )
        }
        val modulesArr = payload.optJSONArray("enabledModules")
        val modules = buildList {
            if (modulesArr != null) {
                for (i in 0 until modulesArr.length()) add(modulesArr.optString(i))
            }
        }
        return VerifyResult(
            valid = true,
            rawToken = rawToken,
            licenseId = licId,
            customerName = cust,
            edition = payload.optString("edition", ""),
            deviceFingerprint = fp,
            maximumSupportedVersion = payload.optString("maximumSupportedVersion", "")
                .ifBlank { payload.optString("maxVersion", "1.9.9") },
            issuedAt = payload.optString("issuedAt", ""),
            enabledModules = modules,
        )
    }

    fun evaluatePasswordStrength(password: String): Pair<String, Int> {
        var score = 0
        if (password.length >= 8) score++
        if (password.length >= 12) score++
        if (password.any { it.isUpperCase() } && password.any { it.isLowerCase() }) score++
        if (password.any { it.isDigit() }) score++
        if (password.any { !it.isLetterOrDigit() }) score++
        val label = when {
            score <= 2 -> "ضعيفة"
            score == 3 -> "متوسطة"
            score == 4 -> "قوية"
            else -> "قوية جداً"
        }
        return label to score
    }

    fun atomicWriteBytes(target: File, bytes: ByteArray) {
        target.parentFile?.mkdirs()
        val tmp = File(target.parentFile, "${target.name}.${randomHex(4)}.tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(target)) {
            target.writeBytes(bytes)
            tmp.delete()
        }
    }

    private fun lockFileFor(vaultFile: File): File =
        File(vaultFile.parentFile ?: File("."), DEFAULT_LOCK_STATE_FILENAME)

    fun readLockoutRemainingSeconds(vaultFile: File): Int {
        val lockFile = lockFileFor(vaultFile)
        if (!lockFile.exists()) return 0
        return try {
            val obj = JSONObject(lockFile.readText(StandardCharsets.UTF_8))
            val lockedUntil = obj.optDouble("lockedUntil", 0.0)
            val nowSec = System.currentTimeMillis() / 1000.0
            if (lockedUntil > nowSec) (lockedUntil - nowSec).toInt() + 1 else 0
        } catch (_: Exception) {
            0
        }
    }

    private fun readFailedAttempts(vaultFile: File): Int {
        val lockFile = lockFileFor(vaultFile)
        if (!lockFile.exists()) return 0
        return try {
            JSONObject(lockFile.readText(StandardCharsets.UTF_8)).optInt("failedAttempts", 0)
        } catch (_: Exception) {
            0
        }
    }

    private fun writeLockState(vaultFile: File, failedAttempts: Int, lockedUntilSec: Double) {
        val obj = JSONObject()
            .put("failedAttempts", failedAttempts)
            .put("lockedUntil", lockedUntilSec)
        atomicWriteBytes(lockFileFor(vaultFile), obj.toString().toByteArray(StandardCharsets.UTF_8))
    }

    private fun clearLockState(vaultFile: File) {
        val lockFile = lockFileFor(vaultFile)
        if (lockFile.exists()) lockFile.delete()
    }

    class AxionOwnerVault private constructor(
        val vaultFile: File,
        private var passwordChars: CharArray,
        private var data: JSONObject,
        private val iterations: Int,
    ) {
        val publicKeyPem: String
            get() = data.getJSONObject("keys").getString("publicPem")

        val publicFingerprint: String
            get() = data.getJSONObject("keys").getString("fingerprintSha256")

        val licenses: List<LicenseRecord>
            get() {
                val arr = data.optJSONArray("licenses") ?: return emptyList()
                return buildList {
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        val histArr = obj.optJSONArray("deviceHistory")
                        val history = buildList {
                            if (histArr != null) {
                                for (j in 0 until histArr.length()) {
                                    val h = histArr.getJSONObject(j)
                                    add(
                                        DeviceHistoryEntry(
                                            previousDeviceFingerprint = h.optString("previousDeviceFingerprint", ""),
                                            replacedAt = h.optString("replacedAt", ""),
                                            reason = h.optString("reason", ""),
                                        ),
                                    )
                                }
                            }
                        }
                        add(
                            LicenseRecord(
                                licenseId = obj.getString("licenseId"),
                                customerName = obj.getString("customerName"),
                                edition = obj.getString("edition"),
                                deviceFingerprint = obj.getString("deviceFingerprint"),
                                maximumSupportedVersion = obj.optString("maximumSupportedVersion", "1.9.9"),
                                status = obj.optString("status", "Active"),
                                issuedAt = obj.optString("issuedAt", ""),
                                updatedAt = obj.optString("updatedAt", ""),
                                rawToken = obj.optString("rawToken", ""),
                                notes = obj.optString("notes", ""),
                                deviceHistory = history,
                            ),
                        )
                    }
                }
            }

        val events: List<VaultEvent>
            get() {
                val arr = data.optJSONArray("events") ?: return emptyList()
                return buildList {
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        add(
                            VaultEvent(
                                id = obj.optString("id", ""),
                                timestamp = obj.optString("timestamp", ""),
                                action = obj.optString("action", ""),
                                targetId = obj.optString("targetId", ""),
                                details = obj.optString("details", ""),
                            ),
                        )
                    }
                }
            }

        fun wipeMemory() {
            passwordChars.fill('\u0000')
            passwordChars = CharArray(0)
            data = JSONObject()
        }

        fun save() {
            if (passwordChars.isEmpty()) throw VaultException("الخزنة مقفلة ولا يمكن الحفظ.")
            data.put("updatedAt", utcNowIso())
            val plaintext = data.toString().toByteArray(StandardCharsets.UTF_8)
            val salt = ByteArray(16).also { secureRandom.nextBytes(it) }
            val saltB64 = Base64.getEncoder().encodeToString(salt)
            val nonce = ByteArray(12).also { secureRandom.nextBytes(it) }
            val key = deriveKeyPbkdf2(passwordChars, salt, iterations)
            val aad = canonicalAad("AES-256-GCM", iterations, saltB64)
            val (ct, tag) = encryptAes256Gcm(key, nonce, plaintext, aad)
            key.fill(0)

            val envelope = JSONObject()
                .put("format", VAULT_FORMAT)
                .put("cipher", "AES-256-GCM")
                .put(
                    "kdf",
                    JSONObject()
                        .put("name", "PBKDF2-HMAC-SHA256")
                        .put("iterations", iterations)
                        .put("salt", saltB64),
                )
                .put("nonce", Base64.getEncoder().encodeToString(nonce))
                .put("tag", Base64.getEncoder().encodeToString(tag))
                .put("ciphertext", Base64.getEncoder().encodeToString(ct))

            atomicWriteBytes(vaultFile, envelope.toString(2).toByteArray(StandardCharsets.UTF_8))
        }

        private fun appendEvent(action: String, targetId: String, details: String) {
            val existing = data.optJSONArray("events") ?: JSONArray()
            val updated = JSONArray()
            updated.put(
                JSONObject()
                    .put("id", "evt_${randomHex(4)}")
                    .put("timestamp", utcNowIso())
                    .put("action", action)
                    .put("targetId", targetId)
                    .put("details", details),
            )
            for (i in 0 until existing.length()) updated.put(existing.get(i))
            data.put("events", updated)
        }

        private fun findLicenseIndex(licenseId: String): Int {
            val arr = data.optJSONArray("licenses") ?: JSONArray()
            for (i in 0 until arr.length()) {
                if (arr.getJSONObject(i).optString("licenseId") == licenseId) return i
            }
            throw VaultException("لم يتم العثور على الترخيص المطلوب ($licenseId).")
        }

        fun issueLicense(
            customerName: String,
            edition: String,
            deviceFingerprint: String,
            maximumSupportedVersion: String = "1.9.9",
            notes: String = "",
        ): LicenseRecord {
            val year = Year.now(ZoneOffset.UTC).value
            val licenseId = "LIC-$year-${randomHex(4)}"
            val now = utcNowIso()
            val privPem = data.getJSONObject("keys").getString("privatePem")
            val (payload, rawToken) = signLicensePayload(
                privatePem = privPem,
                licenseId = licenseId,
                customerName = customerName,
                edition = edition,
                deviceFingerprint = deviceFingerprint,
                maximumSupportedVersion = maximumSupportedVersion,
                issuedAt = now,
            )
            val recordObj = JSONObject()
                .put("licenseId", licenseId)
                .put("customerName", payload.getString("customerName"))
                .put("edition", payload.getString("edition"))
                .put("deviceFingerprint", payload.getString("deviceFingerprint"))
                .put("maximumSupportedVersion", payload.getString("maximumSupportedVersion"))
                .put("status", "Active")
                .put("issuedAt", now)
                .put("updatedAt", now)
                .put("rawToken", rawToken)
                .put("notes", notes.trim())
                .put("deviceHistory", JSONArray())

            val existing = data.optJSONArray("licenses") ?: JSONArray()
            val updated = JSONArray()
            updated.put(recordObj)
            for (i in 0 until existing.length()) updated.put(existing.get(i))
            data.put("licenses", updated)

            appendEvent(
                "ISSUE",
                licenseId,
                "إصدار ترخيص ($edition) للعميل ${payload.getString("customerName")} للجهاز ${payload.getString("deviceFingerprint")}",
            )
            save()
            return licenses.first()
        }

        fun reissueLicense(licenseId: String): LicenseRecord {
            val arr = data.getJSONArray("licenses")
            val rec = arr.getJSONObject(findLicenseIndex(licenseId))
            if (rec.optString("status") == "Revoked") {
                throw VaultException("لا يمكن إعادة إصدار ترخيص ملغى نهائياً.")
            }
            val now = utcNowIso()
            val privPem = data.getJSONObject("keys").getString("privatePem")
            val (_, rawToken) = signLicensePayload(
                privatePem = privPem,
                licenseId = licenseId,
                customerName = rec.getString("customerName"),
                edition = rec.getString("edition"),
                deviceFingerprint = rec.getString("deviceFingerprint"),
                maximumSupportedVersion = rec.optString("maximumSupportedVersion", "1.9.9"),
                issuedAt = now,
            )
            rec.put("rawToken", rawToken)
            rec.put("updatedAt", now)
            appendEvent("REISSUE", licenseId, "إعادة إصدار ملف الترخيص للجهاز ${rec.getString("deviceFingerprint")}")
            save()
            return licenses.first { it.licenseId == licenseId }
        }

        fun transferLicense(licenseId: String, newDeviceFingerprint: String, reason: String = ""): LicenseRecord {
            val newFp = newDeviceFingerprint.trim()
            if (newFp.length < 6) throw VaultException("بصمة الجهاز الجديد غير صالحة (6 أحرف على الأقل).")
            val arr = data.getJSONArray("licenses")
            val rec = arr.getJSONObject(findLicenseIndex(licenseId))
            if (rec.optString("status") == "Revoked") {
                throw VaultException("لا يمكن نقل ترخيص ملغى نهائياً.")
            }
            val oldFp = rec.getString("deviceFingerprint")
            if (oldFp == newFp) throw VaultException("بصمة الجهاز الجديد مطابقة للجهاز الحالي.")
            val now = utcNowIso()
            val privPem = data.getJSONObject("keys").getString("privatePem")
            val (_, rawToken) = signLicensePayload(
                privatePem = privPem,
                licenseId = licenseId,
                customerName = rec.getString("customerName"),
                edition = rec.getString("edition"),
                deviceFingerprint = newFp,
                maximumSupportedVersion = rec.optString("maximumSupportedVersion", "1.9.9"),
                issuedAt = now,
            )
            val hist = rec.optJSONArray("deviceHistory") ?: JSONArray()
            hist.put(
                JSONObject()
                    .put("previousDeviceFingerprint", oldFp)
                    .put("replacedAt", now)
                    .put("reason", reason.trim().ifEmpty { "نقل يدوي من المالك" }),
            )
            rec.put("deviceHistory", hist)
            rec.put("deviceFingerprint", newFp)
            rec.put("rawToken", rawToken)
            rec.put("status", "Active")
            rec.put("updatedAt", now)
            appendEvent("TRANSFER", licenseId, "نقل الترخيص من $oldFp إلى $newFp")
            save()
            return licenses.first { it.licenseId == licenseId }
        }

        fun setLicenseStatus(licenseId: String, nextStatus: String, note: String = ""): LicenseRecord {
            if (nextStatus !in VALID_STATUSES) throw VaultException("حالة الترخيص غير صالحة.")
            val arr = data.getJSONArray("licenses")
            val rec = arr.getJSONObject(findLicenseIndex(licenseId))
            val prev = rec.optString("status", "Active")
            rec.put("status", nextStatus)
            rec.put("updatedAt", utcNowIso())
            val suffix = if (note.isNotBlank()) " — ${note.trim()}" else ""
            appendEvent("STATUS_CHANGE", licenseId, "تغيير الحالة من $prev إلى $nextStatus$suffix")
            save()
            return licenses.first { it.licenseId == licenseId }
        }

        fun changePassword(oldPassword: String, newPassword: String) {
            if (!oldPassword.contentEquals(String(passwordChars))) {
                throw VaultAuthException("كلمة مرور المالك الحالية غير صحيحة.")
            }
            if (newPassword.length < 8) {
                throw VaultException("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.")
            }
            passwordChars.fill('\u0000')
            passwordChars = newPassword.toCharArray()
            appendEvent("PASSWORD_CHANGED", publicFingerprint.take(12), "تم تغيير كلمة مرور الخزنة المشفرة")
            save()
        }

        fun exportEncryptedVaultBytes(): ByteArray = vaultFile.readBytes()

        fun verifyToken(rawOrAxlic: String, expectedFp: String? = null): VerifyResult =
            verifyAx1Token(rawOrAxlic, publicKeyPem, expectedFp)

        companion object {
            fun createNew(
                vaultFile: File,
                password: String,
                overwrite: Boolean = false,
                iterations: Int = DEFAULT_PBKDF2_ITERATIONS,
            ): AxionOwnerVault {
                if (vaultFile.exists() && !overwrite) {
                    throw VaultException("توجد خزنة مشفرة بالفعل. استخدم فتح الخزنة أو استبدلها يدوياً.")
                }
                if (password.length < 8) {
                    throw VaultException("يجب أن تتكون كلمة مرور المالك من 8 أحرف على الأقل.")
                }
                val (privPem, pubPem) = generateEcdsaP256Pair()
                val pubFp = publicKeyFingerprintSha256(pubPem)
                val now = utcNowIso()
                val data = JSONObject()
                    .put("schemaVersion", 1)
                    .put("createdAt", now)
                    .put("updatedAt", now)
                    .put(
                        "keys",
                        JSONObject()
                            .put("curve", "SECP256R1")
                            .put("origin", "generated")
                            .put("privatePem", privPem)
                            .put("publicPem", pubPem)
                            .put("fingerprintSha256", pubFp),
                    )
                    .put("licenses", JSONArray())
                    .put(
                        "events",
                        JSONArray().put(
                            JSONObject()
                                .put("id", "evt_${randomHex(4)}")
                                .put("timestamp", now)
                                .put("action", "VAULT_CREATED")
                                .put("targetId", pubFp.take(12))
                                .put("details", "إنشاء خزنة المالك المشفرة على أندرويد"),
                        ),
                    )
                val vault = AxionOwnerVault(vaultFile, password.toCharArray(), data, iterations)
                vault.save()
                clearLockState(vaultFile)
                return vault
            }

            fun unlock(vaultFile: File, password: String): AxionOwnerVault {
                if (!vaultFile.exists()) {
                    throw VaultException("ملف الخزنة غير موجود. قم باستيراد axion_owner_vault.enc أو إنشاء خزنة جديدة.")
                }
                val remainingLock = readLockoutRemainingSeconds(vaultFile)
                if (remainingLock > 0) {
                    throw VaultLockedException("تم قفل فتح الخزنة مؤقتاً. انتظر $remainingLock ثانية.")
                }
                val envelope = try {
                    JSONObject(vaultFile.readText(StandardCharsets.UTF_8))
                } catch (_: Exception) {
                    throw VaultException("تعذر قراءة ملف الخزنة (تنسيق غير صالح أو تالف).")
                }
                if (envelope.optString("format") != VAULT_FORMAT) {
                    throw VaultException("صيغة ملف الخزنة غير مدعومة.")
                }
                val kdf = envelope.getJSONObject("kdf")
                val cipherName = envelope.getString("cipher")
                val iterations = kdf.getInt("iterations")
                val saltB64 = kdf.getString("salt")
                val salt = Base64.getDecoder().decode(saltB64)
                val nonce = Base64.getDecoder().decode(envelope.getString("nonce"))
                val tag = Base64.getDecoder().decode(envelope.getString("tag"))
                val ciphertext = Base64.getDecoder().decode(envelope.getString("ciphertext"))
                val aad = canonicalAad(cipherName, iterations, saltB64)

                val pwChars = password.toCharArray()
                val key = deriveKeyPbkdf2(pwChars, salt, iterations)
                val plaintext = try {
                    decryptPayload(cipherName, key, nonce, ciphertext, tag, aad)
                } catch (exc: VaultAuthException) {
                    pwChars.fill('\u0000')
                    val failed = readFailedAttempts(vaultFile) + 1
                    val nowSec = System.currentTimeMillis() / 1000.0
                    val lockedUntil = if (failed >= MAX_FAILED_ATTEMPTS) nowSec + LOCKOUT_SECONDS else 0.0
                    writeLockState(vaultFile, failed, lockedUntil)
                    if (lockedUntil > 0) {
                        throw VaultLockedException("تم إدخال كلمة مرور خاطئة $MAX_FAILED_ATTEMPTS مرات. قُفل الدخول لمدة ${LOCKOUT_SECONDS / 60} دقائق.")
                    }
                    throw VaultAuthException("كلمة مرور المالك غير صحيحة. المحاولات المتبقية: ${MAX_FAILED_ATTEMPTS - failed}.")
                } finally {
                    key.fill(0)
                }

                clearLockState(vaultFile)
                val data = JSONObject(String(plaintext, StandardCharsets.UTF_8))
                return AxionOwnerVault(vaultFile, pwChars, data, iterations)
            }

            fun validateVaultEnvelope(rawBytes: ByteArray): Boolean {
                return try {
                    val obj = JSONObject(String(rawBytes, StandardCharsets.UTF_8))
                    obj.optString("format") == VAULT_FORMAT &&
                        obj.has("kdf") &&
                        obj.has("nonce") &&
                        obj.has("tag") &&
                        obj.has("ciphertext")
                } catch (_: Exception) {
                    false
                }
            }
        }
    }
}

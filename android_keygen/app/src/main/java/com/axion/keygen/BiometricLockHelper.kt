package com.axion.keygen

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object BiometricLockHelper {
    private const val PREFS_NAME = "axion_biometric_prefs"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_CT = "wrapped_ct"
    private const val KEY_IV = "wrapped_iv"
    private const val KEYSTORE_ALIAS = "axion_keygen_bio_key_v1"

    fun canUseBiometrics(context: Context): Boolean {
        val manager = BiometricManager.from(context)
        return manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
            BiometricManager.BIOMETRIC_SUCCESS
    }

    fun isEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_ENABLED, false) &&
            !prefs.getString(KEY_CT, null).isNullOrBlank() &&
            !prefs.getString(KEY_IV, null).isNullOrBlank()
    }

    fun clear(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        try {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            if (ks.containsAlias(KEYSTORE_ALIAS)) {
                ks.deleteEntry(KEYSTORE_ALIAS)
            }
        } catch (_: Exception) {
            // Best-effort keystore cleanup
        }
    }

    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(KEYSTORE_ALIAS, null) as? SecretKey)?.let { return it }

        val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            KEYSTORE_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
            .build()
        keyGen.init(spec)
        return keyGen.generateKey()
    }

    fun enableWithPassword(
        activity: FragmentActivity,
        password: String,
        onResult: (Boolean, String) -> Unit,
    ) {
        if (!canUseBiometrics(activity)) {
            onResult(false, "ميزة البصمة غير متوفرة أو غير مفعلة على هذا الجهاز.")
            return
        }
        val cipher = try {
            val key = getOrCreateKey()
            Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(Cipher.ENCRYPT_MODE, key)
            }
        } catch (_: Exception) {
            clear(activity)
            val key = getOrCreateKey()
            Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(Cipher.ENCRYPT_MODE, key)
            }
        }
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle("تفعيل فتح القفل بالبصمة")
            .setSubtitle("ضع بصمتك لربطها بفتح خزنة المالك المشفرة")
            .setNegativeButtonText("إلغاء")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .build()

        val executor = ContextCompat.getMainExecutor(activity)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val authedCipher = result.cryptoObject?.cipher ?: run {
                        onResult(false, "تعذر تهيئة التشفير الحيوي.")
                        return
                    }
                    try {
                        val ct = authedCipher.doFinal(password.toByteArray(StandardCharsets.UTF_8))
                        val iv = authedCipher.iv
                        activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                            .putBoolean(KEY_ENABLED, true)
                            .putString(KEY_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
                            .putString(KEY_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                            .apply()
                        onResult(true, "تم تفعيل فتح الخزنة بالبصمة بنجاح.")
                    } catch (_: Exception) {
                        onResult(false, "فشل حفظ المفتاح الحيوي.")
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onResult(false, errString.toString())
                }
            },
        )
        prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
    }

    fun unlockWithBiometrics(
        activity: FragmentActivity,
        onSuccess: (String) -> Unit,
        onError: (String) -> Unit,
    ) {
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val ctB64 = prefs.getString(KEY_CT, null)
        val ivB64 = prefs.getString(KEY_IV, null)
        if (ctB64.isNullOrBlank() || ivB64.isNullOrBlank()) {
            onError("يرجى فتح الخزنة بكلمة المرور أولاً وتفعيل البصمة.")
            return
        }
        val cipher = try {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            val key = ks.getKey(KEYSTORE_ALIAS, null) as? SecretKey
                ?: run {
                    clear(activity)
                    onError("انتهت صلاحية ربط البصمة. افتح الخزنة بكلمة المرور وأعد تفعيلها.")
                    return
                }
            val iv = Base64.decode(ivB64, Base64.NO_WRAP)
            Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            }
        } catch (_: Exception) {
            clear(activity)
            onError("تغيرت بيانات البصمة على الجهاز. افتح الخزنة بكلمة مرور المالك.")
            return
        }

        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle("فتح خزنة تراخيص AXION")
            .setSubtitle("تحقق بالبصمة للوصول إلى مولد التراخيص")
            .setNegativeButtonText("استخدام كلمة المرور")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .build()

        val prompt = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val authedCipher = result.cryptoObject?.cipher ?: run {
                        onError("تعذر فك تشفير الجلسة.")
                        return
                    }
                    try {
                        val ct = Base64.decode(ctB64, Base64.NO_WRAP)
                        val pw = String(authedCipher.doFinal(ct), StandardCharsets.UTF_8)
                        onSuccess(pw)
                    } catch (_: Exception) {
                        clear(activity)
                        onError("فشل فتح القفل بالبصمة. استخدم كلمة مرور المالك.")
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onError(errString.toString())
                }
            },
        )
        prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
    }
}

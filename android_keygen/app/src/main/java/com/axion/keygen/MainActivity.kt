package com.axion.keygen

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.delay
import java.io.File
import java.util.concurrent.Executors

class MainActivity : FragmentActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private lateinit var vaultFile: File
    private var vault: AxionCrypto.AxionOwnerVault? = null

    private var hasVaultFile by mutableStateOf(false)
    private var isUnlocked by mutableStateOf(false)
    private var isBusy by mutableStateOf(false)
    private var lockoutSeconds by mutableIntStateOf(0)
    private var biometricAvailable by mutableStateOf(false)
    private var biometricEnabled by mutableStateOf(false)

    private var publicKeyPem by mutableStateOf("")
    private var publicFingerprint by mutableStateOf("")
    private var licenses by mutableStateOf<List<LicenseRecord>>(emptyList())
    private var events by mutableStateOf<List<VaultEvent>>(emptyList())
    private var lastIssuedRecord by mutableStateOf<LicenseRecord?>(null)

    private var bannerMessage by mutableStateOf<String?>(null)
    private var bannerIsError by mutableStateOf(false)

    // Allows brief return from system Share Sheet or SAF picker without kicking the owner out immediately.
    private var pausedAtMs: Long = 0L
    private var externalFlowActive: Boolean = false
    private val autoLockGraceMs: Long = 60_000L

    private val importVaultLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        externalFlowActive = false
        if (uri == null) return@registerForActivityResult
        runBg("جاري التحقق من ملف الخزنة...") {
            val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: throw VaultException("تعذر قراءة الملف المحدد.")
            if (!AxionCrypto.AxionOwnerVault.validateVaultEnvelope(bytes)) {
                throw VaultException("الملف المختار ليس خزنة axion_owner_vault.enc صالحة.")
            }
            lockAndWipeInternal(resetBanner = false)
            AxionCrypto.atomicWriteBytes(vaultFile, bytes)
            BiometricLockHelper.clear(this)
            mainHandler.post {
                hasVaultFile = true
                biometricEnabled = false
                lockoutSeconds = AxionCrypto.readLockoutRemainingSeconds(vaultFile)
                showBanner("تم استيراد الخزنة المشفرة بنجاح. أدخل كلمة مرور المالك لفتحها.", false)
            }
        }
    }

    private val exportVaultLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/octet-stream"),
    ) { uri ->
        externalFlowActive = false
        if (uri == null) return@registerForActivityResult
        val currentVault = vault ?: run {
            showBanner("افتح الخزنة أولاً قبل التصدير.", true)
            return@registerForActivityResult
        }
        runBg("جاري حفظ النسخة الاحتياطية المشفرة...") {
            val bytes = currentVault.exportEncryptedVaultBytes()
            contentResolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
                out.flush()
            } ?: throw VaultException("تعذر الكتابة إلى المسار المختار.")
            mainHandler.post {
                showBanner("تم حفظ نسخة axion_owner_vault.enc المشفرة بنجاح.", false)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Block screenshots and app-switcher previews containing sensitive license keys.
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE,
        )

        vaultFile = File(filesDir, AxionCrypto.DEFAULT_VAULT_FILENAME)
        hasVaultFile = vaultFile.exists()
        lockoutSeconds = if (hasVaultFile) AxionCrypto.readLockoutRemainingSeconds(vaultFile) else 0
        biometricAvailable = BiometricLockHelper.canUseBiometrics(this)
        biometricEnabled = BiometricLockHelper.isEnabled(this)

        setContent {
            LaunchedEffect(lockoutSeconds) {
                if (lockoutSeconds > 0) {
                    delay(1000L)
                    lockoutSeconds = AxionCrypto.readLockoutRemainingSeconds(vaultFile)
                }
            }

            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                AxionKeygenTheme {
                    when {
                        !hasVaultFile -> SetupScreen(
                            isBusy = isBusy,
                            bannerMessage = bannerMessage,
                            bannerIsError = bannerIsError,
                            onDismissBanner = { bannerMessage = null },
                            onCreateVault = { pw -> createNewVault(pw) },
                            onImportVault = { launchImportVaultPicker() },
                        )

                        !isUnlocked -> UnlockScreen(
                            isBusy = isBusy,
                            lockoutSeconds = lockoutSeconds,
                            biometricAvailable = biometricAvailable,
                            biometricEnabled = biometricEnabled,
                            bannerMessage = bannerMessage,
                            bannerIsError = bannerIsError,
                            onDismissBanner = { bannerMessage = null },
                            onUnlockWithPassword = { pw -> unlockVault(pw) },
                            onUnlockWithBiometrics = { triggerBiometricUnlock() },
                            onReplaceVaultImport = { launchImportVaultPicker() },
                        )

                        else -> UnlockedScaffold(
                            publicKeyPem = publicKeyPem,
                            publicFingerprint = publicFingerprint,
                            licenses = licenses,
                            events = events,
                            isBusy = isBusy,
                            biometricAvailable = biometricAvailable,
                            biometricEnabled = biometricEnabled,
                            bannerMessage = bannerMessage,
                            bannerIsError = bannerIsError,
                            lastIssuedRecord = lastIssuedRecord,
                            onDismissBanner = { bannerMessage = null },
                            onShowMessage = { msg, isErr -> showBanner(msg, isErr) },
                            onIssueLicense = { customer, edition, fp, maxVersion, notes ->
                                runVaultOp { v ->
                                    val rec = v.issueLicense(customer, edition, fp, maxVersion, notes)
                                    mainHandler.post { lastIssuedRecord = rec }
                                    "تم إصدار وتوقيع الترخيص ${rec.licenseId} بنجاح."
                                }
                            },
                            onReissueLicense = { id ->
                                runVaultOp { v ->
                                    val rec = v.reissueLicense(id)
                                    mainHandler.post { lastIssuedRecord = rec }
                                    "تمت إعادة إصدار ملف الترخيص ${rec.licenseId}."
                                }
                            },
                            onTransferLicense = { id, newFp, reason ->
                                runVaultOp { v ->
                                    val rec = v.transferLicense(id, newFp, reason)
                                    mainHandler.post { lastIssuedRecord = rec }
                                    "تم نقل الترخيص ${rec.licenseId} إلى الجهاز الجديد."
                                }
                            },
                            onSetLicenseStatus = { id, status, note ->
                                runVaultOp { v ->
                                    v.setLicenseStatus(id, status, note)
                                    "تم تحديث حالة الترخيص $id."
                                }
                            },
                            onVerifyToken = { rawOrAxlic, expectedFp ->
                                val currentVault = vault
                                if (currentVault == null) {
                                    VerifyResult(false, "الخزنة مقفلة.")
                                } else {
                                    try {
                                        currentVault.verifyToken(rawOrAxlic, expectedFp)
                                    } catch (exc: Exception) {
                                        VerifyResult(false, exc.message ?: "تعذر فحص التوقيع.")
                                    }
                                }
                            },
                            onToggleBiometric = { enable, confirmPassword ->
                                handleBiometricToggle(enable, confirmPassword)
                            },
                            onChangePassword = { oldPw, newPw ->
                                runVaultOp { v ->
                                    v.changePassword(oldPw, newPw)
                                    BiometricLockHelper.clear(this)
                                    mainHandler.post { biometricEnabled = false }
                                    "تم تحديث كلمة مرور الخزنة. أعد تفعيل البصمة إن رغبت."
                                }
                            },
                            onExportVaultBackup = { launchExportVaultPicker() },
                            onImportVaultReplace = { launchImportVaultPicker() },
                            onShareAxlic = { rec ->
                                externalFlowActive = true
                                try {
                                    ShareHelper.shareAxlic(this, rec)
                                } catch (exc: Exception) {
                                    externalFlowActive = false
                                    showBanner(exc.message ?: "تعذر مشاركة ملف الترخيص.", true)
                                }
                            },
                            onSharePublicKey = {
                                externalFlowActive = true
                                try {
                                    ShareHelper.sharePublicKey(this, publicKeyPem)
                                } catch (exc: Exception) {
                                    externalFlowActive = false
                                    showBanner(exc.message ?: "تعذر مشاركة المفتاح العام.", true)
                                }
                            },
                            onLockNow = {
                                lockAndWipeInternal(resetBanner = false)
                                showBanner("تم قفل الخزنة ومسح المفتاح من الذاكرة.", false)
                            },
                        )
                    }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        biometricAvailable = BiometricLockHelper.canUseBiometrics(this)
        biometricEnabled = BiometricLockHelper.isEnabled(this)
        if (isUnlocked && !externalFlowActive && pausedAtMs > 0L) {
            val elapsed = System.currentTimeMillis() - pausedAtMs
            if (elapsed > autoLockGraceMs) {
                lockAndWipeInternal(resetBanner = false)
                showBanner("تم قفل الخزنة تلقائياً لحماية المفاتيح.", false)
            }
        }
        pausedAtMs = 0L
        externalFlowActive = false
    }

    override fun onStop() {
        super.onStop()
        pausedAtMs = System.currentTimeMillis()
    }

    override fun onDestroy() {
        lockAndWipeInternal(resetBanner = true)
        worker.shutdownNow()
        super.onDestroy()
    }

    private fun showBanner(message: String, isError: Boolean) {
        bannerMessage = message
        bannerIsError = isError
    }

    private fun launchImportVaultPicker() {
        externalFlowActive = true
        try {
            importVaultLauncher.launch(arrayOf("*/*"))
        } catch (_: Exception) {
            externalFlowActive = false
            showBanner("تعذر فتح منتقي الملفات.", true)
        }
    }

    private fun launchExportVaultPicker() {
        externalFlowActive = true
        try {
            exportVaultLauncher.launch(AxionCrypto.DEFAULT_VAULT_FILENAME)
        } catch (_: Exception) {
            externalFlowActive = false
            showBanner("تعذر فتح نافذة حفظ النسخة الاحتياطية.", true)
        }
    }

    private fun runBg(loadingHint: String? = null, block: () -> Unit) {
        if (isBusy) return
        isBusy = true
        if (!loadingHint.isNullOrBlank()) {
            bannerMessage = null
        }
        worker.execute {
            try {
                block()
            } catch (exc: Exception) {
                mainHandler.post {
                    lockoutSeconds = if (vaultFile.exists()) {
                        AxionCrypto.readLockoutRemainingSeconds(vaultFile)
                    } else {
                        0
                    }
                    showBanner(exc.message ?: "حدث خطأ غير متوقع.", true)
                }
            } finally {
                mainHandler.post { isBusy = false }
            }
        }
    }

    private fun createNewVault(password: String) {
        runBg {
            val created = AxionCrypto.AxionOwnerVault.createNew(vaultFile, password, overwrite = false)
            mainHandler.post {
                applyUnlockedVault(created)
                hasVaultFile = true
                showBanner("تم إنشاء الخزنة المشفرة بنجاح. لا تنسَ تصدير نسخة احتياطية.", false)
            }
        }
    }

    private fun unlockVault(password: String) {
        runBg {
            val opened = AxionCrypto.AxionOwnerVault.unlock(vaultFile, password)
            mainHandler.post {
                applyUnlockedVault(opened)
                lockoutSeconds = 0
                showBanner("تم فتح الخزنة بنجاح.", false)
            }
        }
    }

    private fun triggerBiometricUnlock() {
        BiometricLockHelper.unlockWithBiometrics(
            activity = this,
            onSuccess = { recoveredPassword ->
                unlockVault(recoveredPassword)
            },
            onError = { errMsg ->
                biometricEnabled = BiometricLockHelper.isEnabled(this)
                showBanner(errMsg, true)
            },
        )
    }

    private fun handleBiometricToggle(enable: Boolean, confirmPassword: String) {
        if (!enable) {
            BiometricLockHelper.clear(this)
            biometricEnabled = false
            showBanner("تم إيقاف فتح القفل بالبصمة.", false)
            return
        }
        // Verify password matches current vault before binding to Keystore biometric key.
        runBg {
            val verifyOpened = AxionCrypto.AxionOwnerVault.unlock(vaultFile, confirmPassword)
            verifyOpened.wipeMemory()
            mainHandler.post {
                BiometricLockHelper.enableWithPassword(
                    activity = this,
                    password = confirmPassword,
                ) { ok, msg ->
                    biometricEnabled = BiometricLockHelper.isEnabled(this)
                    showBanner(msg, !ok)
                }
            }
        }
    }

    private fun runVaultOp(op: (AxionCrypto.AxionOwnerVault) -> String) {
        val currentVault = vault ?: run {
            showBanner("الخزنة مقفلة.", true)
            return
        }
        runBg {
            val msg = op(currentVault)
            mainHandler.post {
                refreshVaultSnapshots(currentVault)
                showBanner(msg, false)
            }
        }
    }

    private fun applyUnlockedVault(opened: AxionCrypto.AxionOwnerVault) {
        vault?.wipeMemory()
        vault = opened
        isUnlocked = true
        lastIssuedRecord = null
        refreshVaultSnapshots(opened)
    }

    private fun refreshVaultSnapshots(v: AxionCrypto.AxionOwnerVault) {
        publicKeyPem = v.publicKeyPem
        publicFingerprint = v.publicFingerprint
        licenses = v.licenses
        events = v.events
    }

    private fun lockAndWipeInternal(resetBanner: Boolean) {
        vault?.wipeMemory()
        vault = null
        isUnlocked = false
        publicKeyPem = ""
        publicFingerprint = ""
        licenses = emptyList()
        events = emptyList()
        lastIssuedRecord = null
        if (resetBanner) {
            bannerMessage = null
        }
    }
}

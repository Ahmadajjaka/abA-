package com.axion.keygen

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddCircle
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.ListAlt
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.PauseCircle
import androidx.compose.material.icons.rounded.PlayCircle
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class KeygenTab(val label: String, val icon: ImageVector) {
    ISSUE("إصدار", Icons.Rounded.AddCircle),
    REGISTRY("السجل", Icons.Rounded.ListAlt),
    VERIFY("الفحص", Icons.Rounded.VerifiedUser),
    SECURITY("الأمان", Icons.Rounded.Security),
}

@Composable
private fun ownerFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = AxionColors.TealPrimary,
    unfocusedBorderColor = AxionColors.Border,
    focusedTextColor = AxionColors.TextPrimary,
    unfocusedTextColor = AxionColors.TextPrimary,
    focusedLabelColor = AxionColors.TealLight,
    unfocusedLabelColor = AxionColors.TextSecondary,
    cursorColor = AxionColors.TealLight,
    focusedContainerColor = AxionColors.SurfaceElevated,
    unfocusedContainerColor = AxionColors.Surface,
    focusedPlaceholderColor = AxionColors.TextSecondary.copy(alpha = 0.7f),
    unfocusedPlaceholderColor = AxionColors.TextSecondary.copy(alpha = 0.6f),
)

@Composable
private fun FeedbackBanner(
    message: String?,
    isError: Boolean,
    onDismiss: () -> Unit,
) {
    if (message.isNullOrBlank()) return
    val accent = if (isError) AxionColors.Danger else AxionColors.Success
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 12.dp),
        color = accent.copy(alpha = 0.14f),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.55f)),
        shape = RoundedCornerShape(12.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = if (isError) Icons.Rounded.ErrorOutline else Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = accent,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = message,
                color = AxionColors.TextPrimary,
                fontSize = 13.sp,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = onDismiss, contentPadding = PaddingValues(horizontal = 6.dp)) {
                Text("حسناً", color = accent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun VaultHeaderMark(title: String, subtitle: String) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .size(64.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(AxionColors.TealPrimary.copy(alpha = 0.18f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.Shield,
                contentDescription = null,
                tint = AxionColors.Amber,
                modifier = Modifier.size(34.dp),
            )
        }
        Spacer(Modifier.height(14.dp))
        Text(
            text = title,
            color = AxionColors.TextPrimary,
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = subtitle,
            color = AxionColors.TextSecondary,
            fontSize = 13.sp,
            textAlign = TextAlign.Center,
            lineHeight = 20.sp,
        )
    }
}

@Composable
fun SetupScreen(
    isBusy: Boolean,
    bannerMessage: String?,
    bannerIsError: Boolean,
    onDismissBanner: () -> Unit,
    onCreateVault: (String) -> Unit,
    onImportVault: () -> Unit,
) {
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }

    val (strengthLabel, strengthScore) = remember(password) {
        AxionCrypto.evaluatePasswordStrength(password)
    }
    val strengthColor = when {
        strengthScore <= 2 -> AxionColors.Danger
        strengthScore == 3 -> AxionColors.Amber
        else -> AxionColors.Success
    }
    val canCreate = !isBusy && password.length >= 8 && password == confirmPassword

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = AxionColors.Canvas,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Spacer(Modifier.height(10.dp))
            VaultHeaderMark(
                title = "مولد تراخيص AXION",
                subtitle = "خزنة مالك مشفرة تعمل بدون إنترنت بالكامل ومتوافقة مع خزنة Windows",
            )
            Spacer(Modifier.height(6.dp))
            FeedbackBanner(bannerMessage, bannerIsError, onDismissBanner)

            // Import existing Windows vault (Primary recommended action)
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = AxionColors.Surface,
                border = BorderStroke(1.dp, AxionColors.TealPrimary.copy(alpha = 0.55f)),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = "استيراد خزنة Windows الموجودة",
                        color = AxionColors.TextPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = "اختر ملف axion_owner_vault.enc المنقول من جهازك لاستخدام نفس المفاتيح وسجل التراخيص.",
                        color = AxionColors.TextSecondary,
                        fontSize = 13.sp,
                        lineHeight = 19.sp,
                    )
                    Button(
                        onClick = onImportVault,
                        enabled = !isBusy,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Icon(Icons.Rounded.UploadFile, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("استيراد axion_owner_vault.enc", fontWeight = FontWeight.Bold)
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                HorizontalDivider(modifier = Modifier.weight(1f), color = AxionColors.Border)
                Text("أو إنشاء خزنة جديدة", color = AxionColors.TextSecondary, fontSize = 12.sp)
                HorizontalDivider(modifier = Modifier.weight(1f), color = AxionColors.Border)
            }

            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = AxionColors.Surface,
                border = BorderStroke(1.dp, AxionColors.Border),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("كلمة مرور المالك الجديدة") },
                        singleLine = true,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = "إظهار أو إخفاء كلمة المرور",
                                    tint = AxionColors.TextSecondary,
                                )
                            }
                        },
                        colors = ownerFieldColors(),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (password.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            LinearProgressIndicator(
                                progress = { (strengthScore / 5f).coerceIn(0.1f, 1f) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(5.dp)
                                    .clip(RoundedCornerShape(4.dp)),
                                color = strengthColor,
                                trackColor = AxionColors.Border,
                            )
                            Text(
                                text = "قوة كلمة المرور: $strengthLabel",
                                color = strengthColor,
                                fontSize = 12.sp,
                            )
                        }
                    }

                    OutlinedTextField(
                        value = confirmPassword,
                        onValueChange = { confirmPassword = it },
                        label = { Text("تأكيد كلمة المرور") },
                        singleLine = true,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        isError = confirmPassword.isNotEmpty() && confirmPassword != password,
                        supportingText = if (confirmPassword.isNotEmpty() && confirmPassword != password) {
                            { Text("كلمتا المرور غير متطابقتين.", color = AxionColors.Danger) }
                        } else {
                            null
                        },
                        colors = ownerFieldColors(),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedButton(
                        onClick = { onCreateVault(password) },
                        enabled = canCreate,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
                        border = BorderStroke(1.dp, if (canCreate) AxionColors.Amber else AxionColors.Border),
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        if (isBusy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = AxionColors.Amber,
                            )
                            Spacer(Modifier.width(8.dp))
                        } else {
                            Icon(
                                Icons.Rounded.Key,
                                contentDescription = null,
                                tint = if (canCreate) AxionColors.Amber else AxionColors.TextSecondary,
                                modifier = Modifier.size(19.dp),
                            )
                            Spacer(Modifier.width(8.dp))
                        }
                        Text(
                            text = if (isBusy) "جاري التشفير..." else "إنشاء خزنة مشفرة جديدة",
                            color = if (canCreate) AxionColors.Amber else AxionColors.TextSecondary,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Text(
                text = "تنبيه أمني: احتفظ بنسخة احتياطية مشفرة من الخزنة خارج الهاتف. التطبيق لا يتصل بالإنترنت إطلاقاً.",
                color = AxionColors.TextSecondary,
                fontSize = 12.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp),
            )
        }
    }
}

@Composable
fun UnlockScreen(
    isBusy: Boolean,
    lockoutSeconds: Int,
    biometricAvailable: Boolean,
    biometricEnabled: Boolean,
    bannerMessage: String?,
    bannerIsError: Boolean,
    onDismissBanner: () -> Unit,
    onUnlockWithPassword: (String) -> Unit,
    onUnlockWithBiometrics: () -> Unit,
    onReplaceVaultImport: () -> Unit,
) {
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    val isLockedOut = lockoutSeconds > 0

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = AxionColors.Canvas,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            VaultHeaderMark(
                title = "فتح خزنة AXION",
                subtitle = "أدخل كلمة مرور المالك أو استخدم البصمة للوصول إلى مولد التراخيص",
            )
            Spacer(Modifier.height(20.dp))
            FeedbackBanner(bannerMessage, bannerIsError, onDismissBanner)

            if (isLockedOut) {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 14.dp),
                    color = AxionColors.Danger.copy(alpha = 0.14f),
                    border = BorderStroke(1.dp, AxionColors.Danger.copy(alpha = 0.6f)),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Rounded.Lock, contentDescription = null, tint = AxionColors.Danger)
                        Text(
                            text = "تم قفل الدخول مؤقتاً بسبب محاولات خاطئة. يرجى الانتظار $lockoutSeconds ثانية.",
                            color = AxionColors.TextPrimary,
                            fontSize = 13.sp,
                        )
                    }
                }
            }

            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = AxionColors.Surface,
                border = BorderStroke(1.dp, AxionColors.Border),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("كلمة مرور المالك") },
                        singleLine = true,
                        enabled = !isBusy && !isLockedOut,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = "إظهار أو إخفاء كلمة المرور",
                                    tint = AxionColors.TextSecondary,
                                )
                            }
                        },
                        colors = ownerFieldColors(),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Button(
                        onClick = {
                            val pw = password
                            password = ""
                            onUnlockWithPassword(pw)
                        },
                        enabled = !isBusy && !isLockedOut && password.isNotEmpty(),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        if (isBusy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = Color.White,
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("جاري فك التشفير...")
                        } else {
                            Icon(Icons.Rounded.LockOpen, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("فتح الخزنة", fontWeight = FontWeight.Bold)
                        }
                    }

                    if (biometricAvailable && biometricEnabled) {
                        OutlinedButton(
                            onClick = onUnlockWithBiometrics,
                            enabled = !isBusy && !isLockedOut,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp),
                            border = BorderStroke(1.dp, AxionColors.Amber.copy(alpha = 0.8f)),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Icon(
                                Icons.Rounded.Fingerprint,
                                contentDescription = null,
                                tint = AxionColors.Amber,
                                modifier = Modifier.size(22.dp),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("فتح بالبصمة", color = AxionColors.Amber, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
            TextButton(
                onClick = onReplaceVaultImport,
                enabled = !isBusy,
                modifier = Modifier.height(48.dp),
            ) {
                Icon(
                    Icons.Rounded.UploadFile,
                    contentDescription = null,
                    tint = AxionColors.TealLight,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text("استبدال الخزنة بملف axion_owner_vault.enc آخر", color = AxionColors.TealLight, fontSize = 13.sp)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UnlockedScaffold(
    publicKeyPem: String,
    publicFingerprint: String,
    licenses: List<LicenseRecord>,
    events: List<VaultEvent>,
    isBusy: Boolean,
    biometricAvailable: Boolean,
    biometricEnabled: Boolean,
    bannerMessage: String?,
    bannerIsError: Boolean,
    lastIssuedRecord: LicenseRecord?,
    onDismissBanner: () -> Unit,
    onShowMessage: (String, Boolean) -> Unit,
    onIssueLicense: (customer: String, edition: String, fp: String, maxVersion: String, notes: String) -> Unit,
    onReissueLicense: (String) -> Unit,
    onTransferLicense: (licenseId: String, newFp: String, reason: String) -> Unit,
    onSetLicenseStatus: (licenseId: String, status: String, note: String) -> Unit,
    onVerifyToken: (rawOrAxlic: String, expectedFp: String?) -> VerifyResult,
    onToggleBiometric: (enable: Boolean, confirmPassword: String) -> Unit,
    onChangePassword: (oldPw: String, newPw: String) -> Unit,
    onExportVaultBackup: () -> Unit,
    onImportVaultReplace: () -> Unit,
    onShareAxlic: (LicenseRecord) -> Unit,
    onSharePublicKey: () -> Unit,
    onLockNow: () -> Unit,
) {
    var activeTab by remember { mutableStateOf(KeygenTab.ISSUE) }
    var selectedRecordForSheet by remember { mutableStateOf<LicenseRecord?>(null) }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val context = LocalContext.current

    Scaffold(
        containerColor = AxionColors.Canvas,
        topBar = {
            Surface(
                color = AxionColors.Surface,
                border = BorderStroke(0.dp, Color.Transparent),
            ) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(AxionColors.TealPrimary.copy(alpha = 0.2f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    Icons.Rounded.Shield,
                                    contentDescription = null,
                                    tint = AxionColors.Amber,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            Column {
                                Text(
                                    text = "مولد تراخيص AXION",
                                    color = AxionColors.TextPrimary,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    text = "${licenses.size} ترخيص • ${publicFingerprint.take(10)}",
                                    color = AxionColors.TextSecondary,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                )
                            }
                        }

                        IconButton(
                            onClick = onLockNow,
                            modifier = Modifier.size(48.dp),
                        ) {
                            Icon(
                                Icons.Rounded.Lock,
                                contentDescription = "قفل الخزنة",
                                tint = AxionColors.Amber,
                            )
                        }
                    }
                    HorizontalDivider(color = AxionColors.Border)
                }
            }
        },
        bottomBar = {
            Column {
                HorizontalDivider(color = AxionColors.Border)
                NavigationBar(
                    containerColor = AxionColors.Surface,
                    tonalElevation = 0.dp,
                ) {
                    KeygenTab.entries.forEach { tab ->
                        val selected = activeTab == tab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { activeTab = tab },
                            icon = {
                                Icon(
                                    imageVector = tab.icon,
                                    contentDescription = tab.label,
                                )
                            },
                            label = {
                                Text(
                                    text = tab.label,
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = AxionColors.TealLight,
                                selectedTextColor = AxionColors.TealLight,
                                unselectedIconColor = AxionColors.TextSecondary,
                                unselectedTextColor = AxionColors.TextSecondary,
                                indicatorColor = AxionColors.TealPrimary.copy(alpha = 0.22f),
                            ),
                        )
                    }
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            if (isBusy) {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth(),
                    color = AxionColors.TealLight,
                    trackColor = AxionColors.Border,
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 16.dp),
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    if (!bannerMessage.isNullOrBlank()) {
                        Spacer(Modifier.height(10.dp))
                        FeedbackBanner(bannerMessage, bannerIsError, onDismissBanner)
                    }
                    when (activeTab) {
                        KeygenTab.ISSUE -> IssueTab(
                            isBusy = isBusy,
                            lastIssuedRecord = lastIssuedRecord,
                            onPasteRequest = {
                                val text = ShareHelper.readClipboardText(context)
                                if (text.isBlank()) {
                                    onShowMessage("الحافظة فارغة.", true)
                                    null
                                } else {
                                    try {
                                        val info = AxionCrypto.parseAxReqCode(text)
                                        onShowMessage("تم استيراد بيانات طلب التفعيل بنجاح.", false)
                                        info
                                    } catch (exc: Exception) {
                                        onShowMessage(exc.message ?: "تعذر قراءة كود AXREQ1.", true)
                                        null
                                    }
                                }
                            },
                            onDecodeManualRequest = { text ->
                                try {
                                    val info = AxionCrypto.parseAxReqCode(text)
                                    onShowMessage("تم فك كود طلب التفعيل بنجاح.", false)
                                    info
                                } catch (exc: Exception) {
                                    onShowMessage(exc.message ?: "كود AXREQ1 غير صالح.", true)
                                    null
                                }
                            },
                            onIssue = onIssueLicense,
                            onShareAxlic = onShareAxlic,
                            onCopyToken = { rec ->
                                ShareHelper.copyText(context, rec.licenseId, rec.rawToken)
                                onShowMessage("تم نسخ رمز AX1 الخاص بالترخيص ${rec.licenseId}.", false)
                            },
                        )

                        KeygenTab.REGISTRY -> RegistryTab(
                            licenses = licenses,
                            onSelectRecord = { selectedRecordForSheet = it },
                        )

                        KeygenTab.VERIFY -> VerifyTab(
                            publicKeyPem = publicKeyPem,
                            publicFingerprint = publicFingerprint,
                            onCopyFingerprint = {
                                ShareHelper.copyText(context, "AXION Public Fingerprint", publicFingerprint)
                                onShowMessage("تم نسخ بصمة المفتاح العام SHA-256.", false)
                            },
                            onCopyPublicKey = {
                                ShareHelper.copyText(context, "axion_public_key.pem", publicKeyPem)
                                onShowMessage("تم نسخ نص المفتاح العام PEM.", false)
                            },
                            onSharePublicKey = onSharePublicKey,
                            onPasteToken = { ShareHelper.readClipboardText(context) },
                            onVerify = onVerifyToken,
                        )

                        KeygenTab.SECURITY -> SecurityTab(
                            events = events,
                            isBusy = isBusy,
                            biometricAvailable = biometricAvailable,
                            biometricEnabled = biometricEnabled,
                            onToggleBiometric = onToggleBiometric,
                            onChangePassword = onChangePassword,
                            onExportVaultBackup = onExportVaultBackup,
                            onImportVaultReplace = onImportVaultReplace,
                            onLockNow = onLockNow,
                        )
                    }
                }
            }
        }
    }

    val currentSheetRecord = selectedRecordForSheet?.let { selected ->
        licenses.firstOrNull { it.licenseId == selected.licenseId } ?: selected
    }
    if (currentSheetRecord != null) {
        ModalBottomSheet(
            onDismissRequest = { selectedRecordForSheet = null },
            sheetState = sheetState,
            containerColor = AxionColors.Surface,
            contentColor = AxionColors.TextPrimary,
        ) {
            LicenseActionSheet(
                record = currentSheetRecord,
                isBusy = isBusy,
                onShareAxlic = {
                    onShareAxlic(currentSheetRecord)
                    selectedRecordForSheet = null
                },
                onCopyToken = {
                    ShareHelper.copyText(context, currentSheetRecord.licenseId, currentSheetRecord.rawToken)
                    onShowMessage("تم نسخ رمز AX1 بنجاح.", false)
                    selectedRecordForSheet = null
                },
                onReissue = {
                    onReissueLicense(currentSheetRecord.licenseId)
                    selectedRecordForSheet = null
                },
                onTransfer = { newFp, reason ->
                    onTransferLicense(currentSheetRecord.licenseId, newFp, reason)
                    selectedRecordForSheet = null
                },
                onStatusChange = { status, note ->
                    onSetLicenseStatus(currentSheetRecord.licenseId, status, note)
                    selectedRecordForSheet = null
                },
            )
        }
    }
}

@Composable
private fun IssueTab(
    isBusy: Boolean,
    lastIssuedRecord: LicenseRecord?,
    onPasteRequest: () -> AxReqInfo?,
    onDecodeManualRequest: (String) -> AxReqInfo?,
    onIssue: (customer: String, edition: String, fp: String, maxVersion: String, notes: String) -> Unit,
    onShareAxlic: (LicenseRecord) -> Unit,
    onCopyToken: (LicenseRecord) -> Unit,
) {
    var axReqInput by remember { mutableStateOf("") }
    var customerName by remember { mutableStateOf("") }
    var deviceFp by remember { mutableStateOf("") }
    var edition by remember { mutableStateOf("Commercial") }
    var maxVersion by remember { mutableStateOf("1.9.9") }
    var notes by remember { mutableStateOf("") }

    val editions = listOf(
        Triple("Starter", "الأساسية", "لوحة • منتجات • مخزون • مبيعات • شركاء"),
        Triple("Commercial", "التجارية", "تشمل المشتريات والتقارير المتقدمة"),
        Triple("Enterprise", "المؤسسات", "كافة الوحدات بما فيها المحاسبة الكاملة"),
    )
    val selectedModuleDesc = editions.firstOrNull { it.first == edition }?.third.orEmpty()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // AXREQ1 helper card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.TealPrimary.copy(alpha = 0.45f)),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "قراءة طلب التفعيل AXREQ1",
                    color = AxionColors.TealLight,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                )
                OutlinedTextField(
                    value = axReqInput,
                    onValueChange = { axReqInput = it },
                    placeholder = { Text("الصق كود AXREQ1... القادم من العميل") },
                    maxLines = 3,
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedButton(
                        onClick = {
                            onPasteRequest()?.let { info ->
                                deviceFp = info.fp
                                if (info.company.isNotBlank()) customerName = info.company
                                axReqInput = ""
                            }
                        },
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        border = BorderStroke(1.dp, AxionColors.TealPrimary),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Icon(Icons.Rounded.ContentPaste, contentDescription = null, modifier = Modifier.size(18.dp), tint = AxionColors.TealLight)
                        Spacer(Modifier.width(6.dp))
                        Text("لصق وتعبئة", color = AxionColors.TealLight, fontSize = 13.sp)
                    }
                    Button(
                        onClick = {
                            onDecodeManualRequest(axReqInput)?.let { info ->
                                deviceFp = info.fp
                                if (info.company.isNotBlank()) customerName = info.company
                            }
                        },
                        enabled = axReqInput.isNotBlank(),
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AxionColors.SurfaceElevated),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Text("تحليل الكود", color = AxionColors.TextPrimary, fontSize = 13.sp)
                    }
                }
            }
        }

        OutlinedTextField(
            value = customerName,
            onValueChange = { customerName = it },
            label = { Text("اسم العميل أو المنشأة *") },
            singleLine = true,
            colors = ownerFieldColors(),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth(),
        )

        OutlinedTextField(
            value = deviceFp,
            onValueChange = { deviceFp = it.uppercase() },
            label = { Text("بصمة الجهاز *") },
            singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(fontFamily = FontFamily.Monospace),
            colors = ownerFieldColors(),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth(),
        )

        // Edition selection
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                text = "الباقة",
                color = AxionColors.TextSecondary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                editions.forEach { (key, arLabel, _) ->
                    val selected = edition == key
                    Surface(
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .clickable { edition = key },
                        color = if (selected) AxionColors.TealPrimary else AxionColors.Surface,
                        border = BorderStroke(
                            1.dp,
                            if (selected) AxionColors.TealLight else AxionColors.Border,
                        ),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = arLabel,
                                color = if (selected) Color.White else AxionColors.TextPrimary,
                                fontSize = 13.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                            )
                        }
                    }
                }
            }
            Text(
                text = selectedModuleDesc,
                color = AxionColors.TextSecondary,
                fontSize = 12.sp,
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            OutlinedTextField(
                value = maxVersion,
                onValueChange = { maxVersion = it },
                label = { Text("أقصى إصدار مدعوم") },
                singleLine = true,
                colors = ownerFieldColors(),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(0.45f),
            )
            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                label = { Text("ملاحظات (اختياري)") },
                singleLine = true,
                colors = ownerFieldColors(),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(0.55f),
            )
        }

        Button(
            onClick = { onIssue(customerName, edition, deviceFp, maxVersion, notes) },
            enabled = !isBusy && customerName.isNotBlank() && deviceFp.trim().length >= 6,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
            shape = RoundedCornerShape(12.dp),
        ) {
            Icon(Icons.Rounded.Key, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text("إصدار وتوقيع الترخيص الآن", fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }

        if (lastIssuedRecord != null) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = AxionColors.Success.copy(alpha = 0.1f),
                border = BorderStroke(1.dp, AxionColors.Success.copy(alpha = 0.55f)),
                shape = RoundedCornerShape(14.dp),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = AxionColors.Success)
                        Text(
                            text = "تم إصدار ${lastIssuedRecord.licenseId}",
                            color = AxionColors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                        )
                    }
                    Text(
                        text = "${lastIssuedRecord.customerName} • ${lastIssuedRecord.edition} • ${lastIssuedRecord.deviceFingerprint}",
                        color = AxionColors.TextSecondary,
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        text = lastIssuedRecord.rawToken,
                        color = AxionColors.TextPrimary,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(AxionColors.Canvas)
                            .padding(10.dp),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Button(
                            onClick = { onShareAxlic(lastIssuedRecord) },
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("مشاركة .axlic", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = { onCopyToken(lastIssuedRecord) },
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            border = BorderStroke(1.dp, AxionColors.Amber),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(18.dp), tint = AxionColors.Amber)
                            Spacer(Modifier.width(6.dp))
                            Text("نسخ AX1", color = AxionColors.Amber, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
    }
}

@Composable
private fun RegistryTab(
    licenses: List<LicenseRecord>,
    onSelectRecord: (LicenseRecord) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf("ALL") }

    val filtered = remember(licenses, query, statusFilter) {
        val q = query.trim().lowercase()
        licenses.filter { rec ->
            val matchStatus = statusFilter == "ALL" || rec.status == statusFilter
            val matchText = q.isEmpty() ||
                rec.customerName.lowercase().contains(q) ||
                rec.licenseId.lowercase().contains(q) ||
                rec.deviceFingerprint.lowercase().contains(q)
            matchStatus && matchText
        }
    }

    val filterOptions = listOf(
        "ALL" to "الكل (${licenses.size})",
        "Active" to "مفعل",
        "Suspended" to "موقوف",
        "Revoked" to "ملغى",
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text("ابحث بالعميل أو رقم الترخيص أو بصمة الجهاز") },
            singleLine = true,
            leadingIcon = {
                Icon(Icons.Rounded.Search, contentDescription = null, tint = AxionColors.TextSecondary)
            },
            colors = ownerFieldColors(),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth(),
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            filterOptions.forEach { (code, label) ->
                val active = statusFilter == code
                Surface(
                    modifier = Modifier
                        .weight(1f)
                        .height(40.dp)
                        .clickable { statusFilter = code },
                    color = if (active) AxionColors.TealPrimary.copy(alpha = 0.25f) else AxionColors.Surface,
                    border = BorderStroke(
                        1.dp,
                        if (active) AxionColors.TealLight else AxionColors.Border,
                    ),
                    shape = RoundedCornerShape(8.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = label,
                            color = if (active) AxionColors.TealLight else AxionColors.TextSecondary,
                            fontSize = 12.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                            maxLines = 1,
                        )
                    }
                }
            }
        }

        if (filtered.isEmpty()) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = if (licenses.isEmpty()) "لا توجد تراخيص مسجلة بعد. ابدأ بإصدار أول ترخيص." else "لا توجد نتائج مطابقة للبحث.",
                    color = AxionColors.TextSecondary,
                    fontSize = 14.sp,
                    textAlign = TextAlign.Center,
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 16.dp),
            ) {
                items(filtered, key = { it.licenseId }) { rec ->
                    val (statusLabel, statusColor, statusIcon) = when (rec.status) {
                        "Active" -> Triple("مفعل", AxionColors.Success, Icons.Rounded.CheckCircle)
                        "Suspended" -> Triple("موقوف", AxionColors.Amber, Icons.Rounded.PauseCircle)
                        else -> Triple("ملغى", AxionColors.Danger, Icons.Rounded.Block)
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectRecord(rec) }
                            .padding(vertical = 12.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = rec.customerName,
                                color = AxionColors.TextPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Spacer(Modifier.width(8.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(statusIcon, contentDescription = null, tint = statusColor, modifier = Modifier.size(16.dp))
                                Text(statusLabel, color = statusColor, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = "${rec.licenseId} • ${rec.edition}",
                                color = AxionColors.TextSecondary,
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                            )
                            Text(
                                text = rec.issuedAt.take(10),
                                color = AxionColors.TextSecondary,
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                            )
                        }
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = rec.deviceFingerprint,
                            color = AxionColors.TealLight.copy(alpha = 0.85f),
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                    }
                    HorizontalDivider(color = AxionColors.Border.copy(alpha = 0.7f))
                }
            }
        }
    }
}

@Composable
private fun LicenseActionSheet(
    record: LicenseRecord,
    isBusy: Boolean,
    onShareAxlic: () -> Unit,
    onCopyToken: () -> Unit,
    onReissue: () -> Unit,
    onTransfer: (String, String) -> Unit,
    onStatusChange: (String, String) -> Unit,
) {
    var showTransferForm by remember { mutableStateOf(false) }
    var newFp by remember { mutableStateOf("") }
    var transferReason by remember { mutableStateOf("") }
    var confirmRevoke by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = record.customerName,
            color = AxionColors.TextPrimary,
            fontSize = 18.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = "${record.licenseId} • ${record.edition} • أقصى إصدار ${record.maximumSupportedVersion}",
            color = AxionColors.TextSecondary,
            fontSize = 12.sp,
            fontFamily = FontFamily.Monospace,
        )
        Text(
            text = "الجهاز الحالي: ${record.deviceFingerprint}",
            color = AxionColors.TealLight,
            fontSize = 12.sp,
            fontFamily = FontFamily.Monospace,
        )
        if (record.notes.isNotBlank()) {
            Text(
                text = "ملاحظات: ${record.notes}",
                color = AxionColors.TextSecondary,
                fontSize = 12.sp,
            )
        }
        HorizontalDivider(color = AxionColors.Border)

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Button(
                onClick = onShareAxlic,
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                shape = RoundedCornerShape(10.dp),
            ) {
                Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("مشاركة .axlic", fontWeight = FontWeight.Bold)
            }
            OutlinedButton(
                onClick = onCopyToken,
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp),
                border = BorderStroke(1.dp, AxionColors.Amber),
                shape = RoundedCornerShape(10.dp),
            ) {
                Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = AxionColors.Amber, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("نسخ AX1", color = AxionColors.Amber, fontWeight = FontWeight.Bold)
            }
        }

        if (record.status != "Revoked") {
            OutlinedButton(
                onClick = onReissue,
                enabled = !isBusy,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                border = BorderStroke(1.dp, AxionColors.Border),
                shape = RoundedCornerShape(10.dp),
            ) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, tint = AxionColors.TextPrimary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("إعادة إصدار ملف الترخيص", color = AxionColors.TextPrimary)
            }

            OutlinedButton(
                onClick = { showTransferForm = !showTransferForm },
                enabled = !isBusy,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                border = BorderStroke(1.dp, AxionColors.Border),
                shape = RoundedCornerShape(10.dp),
            ) {
                Icon(Icons.Rounded.Devices, contentDescription = null, tint = AxionColors.TealLight, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("نقل الترخيص لجهاز جديد", color = AxionColors.TealLight)
            }

            if (showTransferForm) {
                OutlinedTextField(
                    value = newFp,
                    onValueChange = { newFp = it.uppercase() },
                    label = { Text("بصمة الجهاز الجديد") },
                    singleLine = true,
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = transferReason,
                    onValueChange = { transferReason = it },
                    label = { Text("سبب النقل (اختياري)") },
                    singleLine = true,
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = { onTransfer(newFp, transferReason) },
                    enabled = !isBusy && newFp.trim().length >= 6,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text("تأكيد النقل وتوليد ترخيص جديد", fontWeight = FontWeight.Bold)
                }
            }

            if (record.status == "Active") {
                OutlinedButton(
                    onClick = { onStatusChange("Suspended", "إيقاف مؤقت من الهاتف") },
                    enabled = !isBusy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    border = BorderStroke(1.dp, AxionColors.Amber.copy(alpha = 0.7f)),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Rounded.PauseCircle, contentDescription = null, tint = AxionColors.Amber, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("إيقاف مؤقت", color = AxionColors.Amber)
                }
            } else {
                OutlinedButton(
                    onClick = { onStatusChange("Active", "إعادة تفعيل من الهاتف") },
                    enabled = !isBusy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    border = BorderStroke(1.dp, AxionColors.Success.copy(alpha = 0.7f)),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Rounded.PlayCircle, contentDescription = null, tint = AxionColors.Success, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("إعادة تفعيل", color = AxionColors.Success)
                }
            }

            OutlinedButton(
                onClick = { confirmRevoke = true },
                enabled = !isBusy,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                border = BorderStroke(1.dp, AxionColors.Danger.copy(alpha = 0.7f)),
                shape = RoundedCornerShape(10.dp),
            ) {
                Icon(Icons.Rounded.Block, contentDescription = null, tint = AxionColors.Danger, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("إلغاء الترخيص نهائياً", color = AxionColors.Danger)
            }
        }

        if (record.deviceHistory.isNotEmpty()) {
            HorizontalDivider(color = AxionColors.Border)
            Text("سجل نقل الأجهزة", color = AxionColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            record.deviceHistory.takeLast(5).forEach { entry ->
                Text(
                    text = "${entry.previousDeviceFingerprint} • ${entry.replacedAt.take(10)} (${entry.reason})",
                    color = AxionColors.TextSecondary,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                )
            }
        }
        Spacer(Modifier.height(18.dp))
    }

    if (confirmRevoke) {
        AlertDialog(
            onDismissRequest = { confirmRevoke = false },
            containerColor = AxionColors.SurfaceElevated,
            title = { Text("تأكيد الإلغاء النهائي", color = AxionColors.TextPrimary) },
            text = {
                Text(
                    "هل تريد إلغاء الترخيص ${record.licenseId} نهائياً؟ لا يمكن إعادة إصداره أو نقله بعد الإلغاء.",
                    color = AxionColors.TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmRevoke = false
                        onStatusChange("Revoked", "إلغاء نهائي من الهاتف")
                    },
                ) {
                    Text("إلغاء نهائي", color = AxionColors.Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmRevoke = false }) {
                    Text("تراجع", color = AxionColors.TextSecondary)
                }
            },
        )
    }
}

@Composable
private fun VerifyTab(
    publicKeyPem: String,
    publicFingerprint: String,
    onCopyFingerprint: () -> Unit,
    onCopyPublicKey: () -> Unit,
    onSharePublicKey: () -> Unit,
    onPasteToken: () -> String,
    onVerify: (rawOrAxlic: String, expectedFp: String?) -> VerifyResult,
) {
    var tokenInput by remember { mutableStateOf("") }
    var expectedFp by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<VerifyResult?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.Border),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "المفتاح العام (لربطه بـ AXION ERP)",
                    color = AxionColors.TextPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = "بصمة SHA-256:\n$publicFingerprint",
                    color = AxionColors.TealLight,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(AxionColors.Canvas)
                        .padding(10.dp),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = onCopyFingerprint,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        border = BorderStroke(1.dp, AxionColors.Border),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Text("نسخ البصمة", color = AxionColors.TextPrimary, fontSize = 12.sp)
                    }
                    OutlinedButton(
                        onClick = onCopyPublicKey,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        border = BorderStroke(1.dp, AxionColors.Border),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Text("نسخ PEM", color = AxionColors.TextPrimary, fontSize = 12.sp)
                    }
                }
                Button(
                    onClick = onSharePublicKey,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("مشاركة ملف axion_public_key.pem", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
            }
        }

        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.Border),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "فحص وتوقيع رمز AX1 أو محتوى .axlic",
                    color = AxionColors.TextPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                )
                OutlinedTextField(
                    value = tokenInput,
                    onValueChange = { tokenInput = it },
                    placeholder = { Text("AX1.... أو JSON محتوى ملف .axlic") },
                    minLines = 3,
                    maxLines = 5,
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = expectedFp,
                    onValueChange = { expectedFp = it.uppercase() },
                    label = { Text("بصمة الجهاز المتوقعة (اختياري)") },
                    singleLine = true,
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = { tokenInput = onPasteToken() },
                        modifier = Modifier
                            .weight(0.42f)
                            .height(48.dp),
                        border = BorderStroke(1.dp, AxionColors.Border),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Icon(Icons.Rounded.ContentPaste, contentDescription = null, tint = AxionColors.TealLight, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("لصق", color = AxionColors.TealLight)
                    }
                    Button(
                        onClick = { result = onVerify(tokenInput, expectedFp.ifBlank { null }) },
                        enabled = tokenInput.isNotBlank(),
                        modifier = Modifier
                            .weight(0.58f)
                            .height(48.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Icon(Icons.Rounded.VerifiedUser, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("فحص التوقيع", fontWeight = FontWeight.Bold)
                    }
                }

                result?.let { res ->
                    val accent = if (res.valid) AxionColors.Success else AxionColors.Danger
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        color = accent.copy(alpha = 0.12f),
                        border = BorderStroke(1.dp, accent.copy(alpha = 0.6f)),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    if (res.valid) Icons.Rounded.CheckCircle else Icons.Rounded.ErrorOutline,
                                    contentDescription = null,
                                    tint = accent,
                                    modifier = Modifier.size(18.dp),
                                )
                                Text(
                                    text = if (res.valid) "التوقيع الرقمي صحيح ومعتمد" else "التحقق فشل",
                                    color = accent,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                )
                            }
                            if (res.valid) {
                                Text("العميل: ${res.customerName}", color = AxionColors.TextPrimary, fontSize = 12.sp)
                                Text("الترخيص: ${res.licenseId} • ${res.edition}", color = AxionColors.TextSecondary, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                                Text("الجهاز: ${res.deviceFingerprint}", color = AxionColors.TextSecondary, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                            } else {
                                Text(res.reason, color = AxionColors.TextPrimary, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
    }
}

@Composable
private fun SecurityTab(
    events: List<VaultEvent>,
    isBusy: Boolean,
    biometricAvailable: Boolean,
    biometricEnabled: Boolean,
    onToggleBiometric: (enable: Boolean, confirmPassword: String) -> Unit,
    onChangePassword: (oldPw: String, newPw: String) -> Unit,
    onExportVaultBackup: () -> Unit,
    onImportVaultReplace: () -> Unit,
    onLockNow: () -> Unit,
) {
    var oldPw by remember { mutableStateOf("") }
    var newPw by remember { mutableStateOf("") }
    var showBioDialog by remember { mutableStateOf(false) }
    var bioPasswordInput by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Biometric toggle
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.Border),
            shape = RoundedCornerShape(14.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(Icons.Rounded.Fingerprint, contentDescription = null, tint = AxionColors.Amber)
                    Column {
                        Text("فتح القفل بالبصمة", color = AxionColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text(
                            text = if (biometricAvailable) "مربوط بمفتاح Android Keystore ومُبطل تلقائياً عند تغيير البصمات" else "غير مدعومة أو غير مفعلة في إعدادات الهاتف",
                            color = AxionColors.TextSecondary,
                            fontSize = 12.sp,
                        )
                    }
                }
                Switch(
                    checked = biometricEnabled,
                    enabled = biometricAvailable && !isBusy,
                    onCheckedChange = { wantEnable ->
                        if (wantEnable) {
                            bioPasswordInput = ""
                            showBioDialog = true
                        } else {
                            onToggleBiometric(false, "")
                        }
                    },
                    colors = SwitchDefaults.colors(checkedTrackColor = AxionColors.TealPrimary),
                )
            }
        }

        // Backup & sync vault file
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.Border),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("النسخ الاحتياطي والمزامنة مع Windows", color = AxionColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Text(
                    text = "صدّر ملف axion_owner_vault.enc المشفر لنقله إلى برنامج مولد Windows أو لحفظ نسخة احتياطية آمنة.",
                    color = AxionColors.TextSecondary,
                    fontSize = 12.sp,
                )
                Button(
                    onClick = onExportVaultBackup,
                    enabled = !isBusy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AxionColors.TealPrimary),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("تصدير نسخة مشفرة axion_owner_vault.enc", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
                OutlinedButton(
                    onClick = onImportVaultReplace,
                    enabled = !isBusy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    border = BorderStroke(1.dp, AxionColors.Border),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Rounded.UploadFile, contentDescription = null, tint = AxionColors.TealLight, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("استيراد خزنة محدثة من Windows", color = AxionColors.TealLight, fontSize = 13.sp)
                }
            }
        }

        // Change password
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.Border),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("تغيير كلمة مرور المالك", color = AxionColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = oldPw,
                    onValueChange = { oldPw = it },
                    label = { Text("كلمة المرور الحالية") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = newPw,
                    onValueChange = { newPw = it },
                    label = { Text("كلمة المرور الجديدة (8 أحرف فأكثر)") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedButton(
                    onClick = {
                        onChangePassword(oldPw, newPw)
                        oldPw = ""
                        newPw = ""
                    },
                    enabled = !isBusy && oldPw.isNotEmpty() && newPw.length >= 8,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    border = BorderStroke(1.dp, AxionColors.Amber),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text("تحديث كلمة مرور الخزنة", color = AxionColors.Amber, fontWeight = FontWeight.Bold)
                }
            }
        }

        // Lock now button
        Button(
            onClick = onLockNow,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AxionColors.Danger.copy(alpha = 0.85f)),
            shape = RoundedCornerShape(12.dp),
        ) {
            Icon(Icons.Rounded.Lock, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("قفل الخزنة ومسح الذاكرة الآن", fontWeight = FontWeight.Bold)
        }

        // Audit events
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AxionColors.Surface,
            border = BorderStroke(1.dp, AxionColors.Border),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Rounded.History, contentDescription = null, tint = AxionColors.TealLight, modifier = Modifier.size(18.dp))
                    Text("أحدث عمليات الأمان", color = AxionColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
                if (events.isEmpty()) {
                    Text("لا توجد أحداث مسجلة.", color = AxionColors.TextSecondary, fontSize = 12.sp)
                } else {
                    events.take(20).forEach { evt ->
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "${evt.action} • ${evt.targetId} • ${evt.timestamp.take(16).replace('T', ' ')}",
                                color = AxionColors.TealLight,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace,
                            )
                            Text(
                                text = evt.details,
                                color = AxionColors.TextSecondary,
                                fontSize = 12.sp,
                            )
                        }
                        HorizontalDivider(color = AxionColors.Border.copy(alpha = 0.6f))
                    }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
    }

    if (showBioDialog) {
        AlertDialog(
            onDismissRequest = { showBioDialog = false },
            containerColor = AxionColors.SurfaceElevated,
            title = { Text("تأكيد كلمة المرور لتفعيل البصمة", color = AxionColors.TextPrimary) },
            text = {
                OutlinedTextField(
                    value = bioPasswordInput,
                    onValueChange = { bioPasswordInput = it },
                    label = { Text("كلمة مرور المالك") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    colors = ownerFieldColors(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val pw = bioPasswordInput
                        bioPasswordInput = ""
                        showBioDialog = false
                        onToggleBiometric(true, pw)
                    },
                    enabled = bioPasswordInput.isNotEmpty(),
                ) {
                    Text("متابعة بالبصمة", color = AxionColors.TealLight, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showBioDialog = false }) {
                    Text("إلغاء", color = AxionColors.TextSecondary)
                }
            },
        )
    }
}

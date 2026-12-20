# مولد تراخيص AXION ERP المحلي (دون سيرفر)

تطبيق مكتبي مستقل للمالك فقط يتيح إصدار وإدارة ونقل تراخيص **AXION ERP** مباشرة من مجلد واحد على جهازك دون الحاجة لأي خادم أو اتصال بالإنترنت.

## الملفات
- `app.py` — الواجهة المكتبية الكاملة (إنشاء/فتح الخزنة المشفرة، الإصدار، السجل، النقل، الفحص، وتغيير كلمة المرور).
- `vault_core.py` — نواة التشفير (`AES-256-GCM` + `PBKDF2-HMAC-SHA256` + توقيع `ECDSA P-256` متوافق مع WebCrypto).
- `axion_keygen.ico` — أيقونة Windows المميزة لتطبيق المالك.
- `build_exe.bat` و `AXION_License_Generator.spec` — بناء ملف تشغيل واحد `AXION_License_Generator.exe` على Windows.
- `test_vault_core.py` — اختبارات وحدة للتشفير والقفل والإصدار والنقل والتصدير.

## الطريقة الأولى: البناء المباشر على GitHub (موصى به)
1. ارفع المشروع إلى GitHub.
2. افتح تبويب **Actions** → اختر **`Build Windows EXEs (AXION ERP + License Generator)`** → اضغط **Run workflow** (أو أطلق وسم إصدار مثل `v1.0.0`).
3. بعد اكتمال البناء، ستجد ملفات EXE جاهزة للتحميل من **Artifacts** ومن **GitHub Releases**:
   - `AXION-ERP-Setup-*.exe` (مثبّت Windows للعميل)
   - `AXION-ERP-Portable-*.exe` (نسخة محمولة للعميل)
   - `AXION_License_Generator.exe` (مولد التراخيص للمالك فقط)
   - `SHA256SUMS.txt` (بصمات التحقق من سلامة الملفات)

> اختياري: لتضمين المفتاح العام داخل نسخة العميل تلقائياً، أضف **المفتاح العام فقط (`axion_public_key.pem`)** كـ GitHub Secret باسم `AXION_PUBLIC_KEY_PEM`. لا تضع المفتاح الخاص في GitHub أبداً.

## الطريقة الثانية: البناء المحلي على Windows
1. ثبّت Python 3.11+ على جهاز المالك فقط.
2. افتح مجلد `tools/axion_keygen` وشغّل `build_exe.bat`.
3. انسخ الملف الناتج `dist\AXION_License_Generator.exe` إلى مجلدك الخاص وشغّله بالنقر المزدوج.

## تنبيه أمني مهم
- **لا ترسل** ملف المولد أو `axion_owner_vault.enc` أو المفتاح الخاص إلى أي عميل أو مستودع عام.
- احتفظ بنسخة احتياطية مشفرة من `axion_owner_vault.enc` عبر زر **حفظ نسخة احتياطية مشفرة** داخل تبويب الأمان.

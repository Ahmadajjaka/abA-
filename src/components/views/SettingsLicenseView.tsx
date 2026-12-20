import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  Palette,
  RotateCcw,
  Shield,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import { t } from '../../core/i18n';
import {
  createActivationRequestCode,
  getBundledPublicKeyPem,
  parseAxLicFile,
  verifyEcdsaOfflineTokenAsync,
} from '../../core/licensing';
import { createInitialErpState } from '../../core/seed';
import { createBackupBundle, validateAndParseBackup } from '../../core/storage';
import type { ErpState, Language, User, UserRoleId } from '../../core/types';

interface SettingsLicenseViewProps {
  state: ErpState;
  lang: Language;
  actor: User;
  onUpdateState: (next: ErpState) => void;
}

export const SettingsLicenseView: React.FC<SettingsLicenseViewProps> = ({
  state,
  lang,
  actor,
  onUpdateState,
}) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'branding' | 'users' | 'backup' | 'license' | 'audit'>('branding');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Company & Branding draft state
  const [companyName, setCompanyName] = useState(state.company.companyName);
  const [taxNumber, setTaxNumber] = useState(state.company.taxNumber);
  const [phone, setPhone] = useState(state.company.phone);
  const [address, setAddress] = useState(state.company.address);
  const [invoiceHeader, setInvoiceHeader] = useState(state.company.invoiceHeader);
  const [invoiceFooter, setInvoiceFooter] = useState(state.company.invoiceFooter);
  const [displayName, setDisplayName] = useState(state.branding.displayName);
  const [primaryColor, setPrimaryColor] = useState(state.branding.primaryColor);
  const [accentColor, setAccentColor] = useState(state.branding.accentColor);
  const [taxPct, setTaxPct] = useState(String(state.company.defaultTaxRateBps / 100));

  // New user form
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRoleId, setNewRoleId] = useState<UserRoleId>('role_cashier');
  const [newPassword, setNewPassword] = useState('');

  // Licensing form
  const [licenseInput, setLicenseInput] = useState(state.license?.rawToken || '');
  const [verifyingLicense, setVerifyingLicense] = useState(false);

  const handleSaveBranding = (e: React.FormEvent) => {
    e.preventDefault();
    const bps = Math.max(0, Math.round((parseFloat(taxPct) || 0) * 100));
    onUpdateState({
      ...state,
      company: {
        ...state.company,
        companyName: companyName.trim() || state.company.companyName,
        taxNumber: taxNumber.trim(),
        phone: phone.trim(),
        address: address.trim(),
        invoiceHeader: invoiceHeader.trim(),
        invoiceFooter: invoiceFooter.trim(),
        defaultTaxRateBps: bps,
      },
      branding: {
        ...state.branding,
        displayName: displayName.trim() || 'AXION ERP',
        primaryColor,
        accentColor,
      },
      auditLogs: [
        {
          id: `aud_${Date.now()}`,
          userId: actor.id,
          userName: actor.fullName,
          action: 'UPDATE_BRANDING_SETTINGS',
          entityType: 'CompanySettings',
          entityId: '1',
          summary: `تحديث بيانات المنشأة والهوية البصرية (${companyName})`,
          createdAt: new Date().toISOString(),
        },
        ...state.auditLogs,
      ],
    });
    setFeedback({
      ok: true,
      msg: t(lang, 'تم حفظ بيانات المنشأة وتطبيق الهوية البصرية بنجاح.', 'Company & white-label branding updated.'),
    });
  };

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword.trim()) return;
    const newUser: User = {
      id: `usr_${Date.now().toString(36)}`,
      username: newUsername.trim(),
      fullName: newFullName.trim() || newUsername.trim(),
      email: `${newUsername.trim()}@axion-erp.local`,
      roleId: newRoleId,
      passwordHash: `sha256:${newPassword}`,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    onUpdateState({
      ...state,
      users: [...state.users, newUser],
      auditLogs: [
        {
          id: `aud_${Date.now()}`,
          userId: actor.id,
          userName: actor.fullName,
          action: 'CREATE_USER',
          entityType: 'User',
          entityId: newUser.id,
          summary: `إضافة مستخدم جديد (${newUser.username})`,
          createdAt: new Date().toISOString(),
        },
        ...state.auditLogs,
      ],
    });
    setNewUsername('');
    setNewFullName('');
    setNewPassword('');
    setFeedback({ ok: true, msg: t(lang, 'تم إضافة المستخدم بنجاح.', 'User created.') });
  };

  const handleExportBackup = () => {
    const { bundleJson, record } = createBackupBundle(state, 'نسخة يدوية مشفرة ومحفوظة');
    const blob = new Blob([bundleJson], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = record.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onUpdateState({
      ...state,
      backups: [record, ...state.backups],
      auditLogs: [
        {
          id: `aud_${Date.now()}`,
          userId: actor.id,
          userName: actor.fullName,
          action: 'EXPORT_BACKUP',
          entityType: 'Backup',
          entityId: record.id,
          summary: `تصدير نسخة احتياطية ${record.fileName} (${record.checksum})`,
          createdAt: new Date().toISOString(),
        },
        ...state.auditLogs,
      ],
    });
    setFeedback({
      ok: true,
      msg: t(lang, `تم تنزيل النسخة الاحتياطية ${record.fileName}`, `Backup ${record.fileName} downloaded.`),
    });
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const res = validateAndParseBackup(content);
      if (!res.valid) {
        setFeedback({ ok: false, msg: res.error });
        return;
      }
      onUpdateState(res.state);
      setFeedback({
        ok: true,
        msg: t(lang, 'تم التحقق من سلامة النسخة واستعادة قاعدة البيانات بنجاح.', 'Backup checksum verified & restored.'),
      });
    };
    reader.readAsText(file);
  };

  const handleVerifyLicense = async () => {
    setVerifyingLicense(true);
    const cleanedKey = parseAxLicFile(licenseInput);
    try {
      const trustedPubKey = getBundledPublicKeyPem() || state.trustedPublicKeyPem;
      if (!trustedPubKey) {
        setFeedback({
          ok: false,
          msg: t(
            lang,
            'هذه النسخة غير مهيأة بمفتاح التحقق بعد. يرجى استخدام النسخة الرسمية المجهّزة من المالك.',
            'This build does not include a verification key yet. Please use the official owner-issued build.'
          ),
        });
        return;
      }
      const offline = await verifyEcdsaOfflineTokenAsync(
        cleanedKey,
        trustedPubKey,
        state.deviceFingerprint
      );
      if (!offline.valid) {
        setFeedback({ ok: false, msg: offline.reason });
        return;
      }
      onUpdateState({
        ...state,
        license: offline.activation,
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            userId: actor.id,
            userName: actor.fullName,
            action: 'ACTIVATE_LICENSE_OFFLINE',
            entityType: 'License',
            entityId: offline.activation.payload.licenseId,
            summary: `تفعيل ترخيص محلي دون سيرفر ${offline.activation.payload.edition}`,
            createdAt: new Date().toISOString(),
          },
          ...state.auditLogs,
        ],
      });
      setFeedback({
        ok: true,
        msg: t(
          lang,
          `تم التفعيل المحلي دون سيرفر بنجاح (${offline.activation.payload.edition}).`,
          `Offline activated (${offline.activation.payload.edition}).`
        ),
      });
    } finally {
      setVerifyingLicense(false);
    }
  };

  const handleUploadAxLic = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setLicenseInput(parseAxLicFile(String(reader.result || '')));
      setFeedback(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDeactivateLicense = () => {
    onUpdateState({
      ...state,
      license: null,
      auditLogs: [
        {
          id: `aud_${Date.now()}`,
          userId: actor.id,
          userName: actor.fullName,
          action: 'LOCK_LICENSE',
          entityType: 'License',
          entityId: state.license?.payload.licenseId || 'NONE',
          summary: 'إلغاء تفعيل الترخيص على هذا الجهاز وقفل التطبيق',
          createdAt: new Date().toISOString(),
        },
        ...state.auditLogs,
      ],
    });
  };

  const activationReq = createActivationRequestCode(state.deviceFingerprint, state.company.companyName);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
        {[
          { id: 'branding', label: t(lang, 'الهوية والمنشأة', 'Company & Branding'), icon: Palette },
          { id: 'users', label: t(lang, 'المستخدمون والصلاحيات', 'Users & RBAC'), icon: Users },
          { id: 'backup', label: t(lang, 'النسخ الاحتياطي', 'Backup & Restore'), icon: Download },
          { id: 'license', label: t(lang, 'الترخيص الدائم', 'Perpetual License'), icon: KeyRound },
          { id: 'audit', label: t(lang, 'سجل التدقيق', 'Audit Log'), icon: Shield },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center gap-2 ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* TAB 1: Company & White-Label Branding */}
      {tab === 'branding' && (
        <form onSubmit={handleSaveBranding} className="rounded-lg border border-slate-200 bg-white p-6 space-y-5 max-w-3xl text-xs">
          <div className="space-y-1 border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t(lang, 'تخصيص هوية العميل وإعدادات المنشأة', 'White-Label Branding & Company Settings')}
            </h3>
            <p className="text-slate-500">
              {t(
                lang,
                'يتغير اسم النظام وألوان الهوية وترويسة الفواتير لحظياً دون إعادة بناء التطبيق.',
                'Changes apply immediately at runtime across the workspace and printed documents.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'اسم المنشأة', 'Company Name')}</label>
              <input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'الاسم التجاري للنظام', 'App Display Name')}</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'الرقم الضريبي', 'Tax Number')}</label>
              <input
                value={taxNumber}
                onChange={(e) => setTaxNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'نسبة الضريبة الافتراضية (%)', 'Default Tax (%)')}</label>
              <input
                type="number"
                step="0.1"
                value={taxPct}
                onChange={(e) => setTaxPct(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'الهاتف', 'Phone')}</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'العنوان', 'Address')}</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-semibold text-slate-700">{t(lang, 'ترويسة الفواتير', 'Invoice Header')}</label>
              <input
                value={invoiceHeader}
                onChange={(e) => setInvoiceHeader(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-semibold text-slate-700">{t(lang, 'تذييل الفواتير', 'Invoice Footer')}</label>
              <input
                value={invoiceFooter}
                onChange={(e) => setInvoiceFooter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'اللون الرئيسي', 'Primary Brand Color')}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-9 w-12 rounded border border-slate-200 cursor-pointer"
                />
                <input
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'لون التمييز', 'Accent Color')}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-9 w-12 rounded border border-slate-200 cursor-pointer"
                />
                <input
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="rounded-lg px-5 py-2 font-semibold text-white"
              style={{ backgroundColor: primaryColor }}
            >
              {t(lang, 'حفظ وتطبيق الهوية', 'Save & Apply Branding')}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: Users & RBAC */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'اسم المستخدم', 'Username')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الاسم الكامل', 'Full Name')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الدور الوظيفي', 'Role')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الصلاحيات', 'Modules')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.users.map((u) => {
                  const role = state.roles.find((r) => r.roleId === u.roleId);
                  return (
                    <tr key={u.id}>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-slate-900">{u.username}</td>
                      <td className="py-3 px-4 text-slate-800">{u.fullName}</td>
                      <td className="py-3 px-4 font-semibold text-indigo-700">
                        {role ? (isAr ? role.nameAr : role.nameEn) : u.roleId}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {role ? `${role.modules.length} ${t(lang, 'وحدات', 'modules')}` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleAddUser} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 text-xs h-fit">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
              {t(lang, 'إضافة مستخدم جديد', 'Create User')}
            </h3>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'اسم المستخدم', 'Username')}</label>
              <input
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'الاسم الكامل', 'Full Name')}</label>
              <input
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'الدور والصلاحية', 'Role')}</label>
              <select
                value={newRoleId}
                onChange={(e) => setNewRoleId(e.target.value as UserRoleId)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {state.roles.map((r) => (
                  <option key={r.roleId} value={r.roleId}>
                    {isAr ? r.nameAr : r.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'كلمة المرور', 'Password')}</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                required
              />
            </div>
            <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white">
              {t(lang, 'حفظ المستخدم', 'Add User')}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: Backup & Restore */}
      {tab === 'backup' && (
        <div className="space-y-5 max-w-3xl">
          <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              {t(lang, 'النسخ الاحتياطي واستعادة البيانات مع التحقق من السلامة', 'Verified Backup & Restore')}
            </h3>
            <p className="text-slate-500">
              {t(
                lang,
                'يتم إنشاء حزمة نسخ احتياطي كاملة مع بصمة تحقق CRC32 لضمان سلامة قاعدة البيانات قبل الاستعادة.',
                'Creates a complete checksummed backup bundle verified before restore.'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-semibold text-white"
              >
                <Download className="h-4 w-4" />
                <span>{t(lang, 'إنشاء وتنزيل نسخة احتياطية الآن', 'Create & Download Backup')}</span>
              </button>

              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 font-semibold text-slate-700 cursor-pointer">
                <Upload className="h-4 w-4 text-indigo-600" />
                <span>{t(lang, 'استعادة من ملف نسخة احتياطية', 'Restore from Backup File')}</span>
                <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
              </label>

              <button
                type="button"
                onClick={() => {
                  onUpdateState({
                    ...createInitialErpState(state.deviceFingerprint),
                    license: state.license,
                  });
                  setFeedback({
                    ok: true,
                    msg: t(lang, 'تمت إعادة ضبط البيانات التجريبية الافتراضية.', 'Demo database reset.'),
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-2 font-semibold text-red-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t(lang, 'إعادة ضبط البيانات الافتراضية', 'Reset Seed Data')}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold">
              {t(lang, 'سجل النسخ الاحتياطية', 'Backup History')}
            </div>
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'الملف', 'File')}</th>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'التاريخ', 'Date')}</th>
                  <th className="py-2.5 px-4 text-start">Checksum</th>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'ملاحظة', 'Note')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.backups.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-4 font-mono-tabular font-semibold">{b.fileName}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{b.createdAt.slice(0, 16)}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-emerald-700">{b.checksum}</td>
                    <td className="py-2.5 px-4 text-slate-600">{b.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Perpetual License */}
      {tab === 'license' && (
        <div className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6 space-y-5 text-xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t(lang, 'إدارة الرخصة الدائمة لجهاز واحد', 'Single-Device Perpetual License Manager')}
            </h3>
            <span className="font-mono-tabular font-bold text-emerald-700">
              {state.license?.status === 'Active' ? `${state.license.payload.edition} · Active` : 'Unlicensed'}
            </span>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-500">{t(lang, 'بصمة الجهاز الحالية:', 'Device Fingerprint:')}</span>
              <span className="font-mono-tabular font-bold text-slate-900">{state.deviceFingerprint}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{t(lang, 'معرف طلب التفعيل (للبائع):', 'Activation Request Code:')}</span>
              <span className="font-mono-tabular text-slate-700 truncate max-w-xs">{activationReq}</span>
            </div>
            {state.license && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t(lang, 'رقم الترخيص:', 'License ID:')}</span>
                  <span className="font-mono-tabular font-semibold">{state.license.payload.licenseId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t(lang, 'المرخص له:', 'Licensed To:')}</span>
                  <span className="font-semibold">{state.license.payload.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t(lang, 'أقصى إصدار مسموح:', 'Max Supported Version:')}</span>
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {state.license.payload.maximumSupportedVersion ||
                      (state.license.payload as { maxVersion?: string }).maxVersion ||
                      '1.9.9'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t(lang, 'الوحدات المفعلة:', 'Enabled Modules:')}</span>
                  <span className="font-mono-tabular text-indigo-700">
                    {state.license.payload.enabledModules.join(', ')}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="space-y-2">
            <label className="block font-semibold text-slate-700">
              {t(lang, 'تفعيل أو ترقية الباقة بمفتاح معتمد من المالك', 'Activate / Upgrade with Owner License Key')}
            </label>
            <textarea
              rows={3}
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder={t(lang, 'أدخل مفتاح الترخيص المخصص أو رمز AX1...', 'Enter custom license key or AX1 token...')}
              className="w-full rounded-lg border border-slate-200 p-3 font-mono-tabular"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeactivateLicense}
                  className="rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-3.5 py-2 font-semibold text-red-700"
                >
                  {t(lang, 'إلغاء التفعيل وقفل التطبيق', 'Deactivate & Lock App')}
                </button>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 font-semibold text-slate-700 cursor-pointer">
                  <Upload className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{t(lang, 'استيراد .axlic', 'Import .axlic')}</span>
                  <input type="file" accept=".axlic,.txt,.json" onChange={handleUploadAxLic} className="hidden" />
                </label>
              </div>
              <button
                type="button"
                disabled={verifyingLicense}
                onClick={() => void handleVerifyLicense()}
                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-4 py-2 font-semibold text-white"
              >
                {verifyingLicense
                  ? t(lang, 'جارٍ التحقق...', 'Verifying...')
                  : t(lang, 'تحقق وتفعيل الرخصة', 'Verify & Activate')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Immutable Audit Log */}
      {tab === 'audit' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {t(lang, 'سجل التدقيق غير القابل للتعديل (Immutable Audit Trail)', 'Immutable Audit Log')}
            </h3>
            <span className="text-xs text-slate-500">
              {state.auditLogs.length} {t(lang, 'عملية مسجلة', 'events')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'الوقت', 'Timestamp')}</th>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'المستخدم', 'User')}</th>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'الإجراء', 'Action')}</th>
                  <th className="py-2.5 px-4 text-start">{t(lang, 'التفاصيل', 'Summary')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-500">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">{log.userName}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-indigo-700 font-semibold">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

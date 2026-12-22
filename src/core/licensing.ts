import type { ErpModuleKey, LicenseActivation, LicenseEdition, LicensePayload } from './types';

export const CURRENT_APP_VERSION = '1.0.0';

const EDITION_MODULES: Record<LicenseEdition, ErpModuleKey[]> = {
  Starter: ['dashboard', 'products', 'inventory', 'sales', 'partners', 'settings'],
  Commercial: [
    'dashboard',
    'products',
    'inventory',
    'sales',
    'purchases',
    'partners',
    'reports',
    'settings',
  ],
  Enterprise: [
    'dashboard',
    'products',
    'inventory',
    'sales',
    'purchases',
    'partners',
    'accounting',
    'reports',
    'settings',
  ],
};

function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (ch + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0').toUpperCase() + h2.toString(16).padStart(8, '0').toUpperCase();
}

export function getModulesForEdition(edition: LicenseEdition): ErpModuleKey[] {
  return EDITION_MODULES[edition];
}

export function generateDeviceFingerprint(seedHint?: string): string {
  if (seedHint) {
    return `AX-DEV-${fnv1a64Hex(seedHint).slice(0, 12)}`;
  }
  if (typeof navigator !== 'undefined' && typeof window !== 'undefined') {
    const raw = [
      navigator.platform || 'Win64',
      navigator.language || 'ar',
      String(navigator.hardwareConcurrency || 8),
      String(window.screen?.width || 1920),
      String(window.screen?.height || 1080),
      'ATLAS-SINGLE-DEVICE',
    ].join('|');
    return `AX-DEV-${fnv1a64Hex(raw).slice(0, 12)}`;
  }
  return 'AX-DEV-94F2A81C0E3B';
}

function encodeBase64Utf8(text: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(text, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64UrlToUint8Array(str: string): Uint8Array {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function pemSpkiToDer(pem: string): Uint8Array {
  const cleaned = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(cleaned, 'base64'));
  }
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function cleanTokenText(input: string): string {
  return input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '')
    .trim();
}

export function validatePublicKeyPem(
  pem: string
): { valid: true; normalizedPem: string } | { valid: false; reason: string } {
  const cleaned = pem.replace(/\\r\\n|\\n/g, '\n').replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return { valid: false, reason: 'يرجى لصق أو اختيار ملف المفتاح العام بصيغة PEM.' };
  }
  if (/PRIVATE\s+KEY/i.test(cleaned)) {
    return {
      valid: false,
      reason: 'خطأ أمني: لا يُسمح بإدخال المفتاح الخاص داخل تطبيق العميل. استخدم المفتاح العام (BEGIN PUBLIC KEY) فقط.',
    };
  }
  if (!cleaned.includes('-----BEGIN PUBLIC KEY-----') || !cleaned.includes('-----END PUBLIC KEY-----')) {
    return {
      valid: false,
      reason: 'صيغة المفتاح العام غير صالحة (يجب أن يبدأ بـ BEGIN PUBLIC KEY).',
    };
  }
  return { valid: true, normalizedPem: `${cleaned}\n` };
}

export function getBundledPublicKeyPem(): string | undefined {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const raw = env?.VITE_AXION_PUBLIC_KEY_PEM;
  if (!raw || !raw.trim()) return undefined;
  const check = validatePublicKeyPem(raw);
  return check.valid ? check.normalizedPem : undefined;
}

export async function computePublicKeyFingerprintAsync(publicKeyPem: string): Promise<string> {
  const check = validatePublicKeyPem(publicKeyPem);
  if (!check.valid) return '';
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return '';
  try {
    const der = pemSpkiToDer(check.normalizedPem);
    await subtle.importKey(
      'spki',
      toArrayBuffer(der),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const digest = new Uint8Array(await subtle.digest('SHA-256', toArrayBuffer(der)));
    return Array.from(digest)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  } catch {
    return '';
  }
}

/**
 * Pure offline ECDSA P-256 verification using ONLY the vendor's SPKI Public Key.
 * Never embeds or requires any private key in client/browser builds.
 */
export async function verifyEcdsaOfflineTokenAsync(
  rawToken: string,
  publicKeyPem: string,
  currentDeviceFingerprint: string
): Promise<{ valid: true; activation: LicenseActivation } | { valid: false; reason: string }> {
  const trimmed = cleanTokenText(rawToken).replace(/\s+/g, '');
  const fp = cleanTokenText(currentDeviceFingerprint);
  if (!trimmed.startsWith('AX1.')) {
    return { valid: false, reason: 'رمز الترخيص غير متصل يتطلب صيغة ECDSA الموقّعة (AX1.).' };
  }
  const pubCheck = validatePublicKeyPem(publicKeyPem);
  if (!pubCheck.valid) {
    return { valid: false, reason: pubCheck.reason };
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'بنية ملف الترخيص ناقصة أو تالفة.' };
  }

  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      return { valid: false, reason: 'بيئة التشفير WebCrypto غير متوفرة.' };
    }

    const spkiDer = pemSpkiToDer(pubCheck.normalizedPem);
    const key = await subtle.importKey(
      'spki',
      toArrayBuffer(spkiDer),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );

    const payloadBytes = new TextEncoder().encode(parts[1]);
    const sigBytes = fromBase64UrlToUint8Array(parts[2]);

    const verified = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      toArrayBuffer(sigBytes),
      toArrayBuffer(payloadBytes)
    );

    if (!verified) {
      const digest = new Uint8Array(await subtle.digest('SHA-256', toArrayBuffer(spkiDer)));
      const fpShort = Array.from(digest)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
        .slice(0, 10);
      return {
        valid: false,
        reason: `فشل التحقق من التوقيع الرقمي: إما أن الترخيص صادر من خزنة مختلفة عن المفتاح العام المدمج في هذه النسخة (${fpShort})، أو أنه معدّل.`,
      };
    }

    const decodedJson = new TextDecoder().decode(fromBase64UrlToUint8Array(parts[1]));
    const rawPayload = JSON.parse(decodedJson) as LicensePayload & { maxVersion?: string };
    const normalizedMaxVersion = rawPayload.maximumSupportedVersion || rawPayload.maxVersion || '1.9.9';
    const payload: LicensePayload = {
      ...rawPayload,
      maximumSupportedVersion: normalizedMaxVersion,
    };
    if (!payload.licenseId || !payload.customerName || !payload.deviceFingerprint) {
      return { valid: false, reason: 'بيانات الترخيص غير مكتملة.' };
    }
    if (payload.perpetual !== true || payload.maxDevices !== 1) {
      return { valid: false, reason: 'نموذج الترخيص غير معتمد للإصدار الدائم.' };
    }
    if (payload.deviceFingerprint !== fp) {
      return {
        valid: false,
        reason: `هذا الترخيص مرتبط بجهاز آخر (${payload.deviceFingerprint} ≠ ${fp}).`,
      };
    }

    return {
      valid: true,
      activation: {
        payload,
        signature: parts[2],
        rawToken: trimmed,
        activatedAt: new Date().toISOString(),
        status: 'Active',
        verificationMode: 'offline',
      },
    };
  } catch {
    return { valid: false, reason: 'تعذر التحقق من التوقيع الرقمي للترخيص.' };
  }
}

export function isModuleEnabled(license: LicenseActivation | null, mod: ErpModuleKey): boolean {
  if (!license || license.status !== 'Active') {
    return false;
  }
  return license.payload.enabledModules.includes(mod);
}

export function createActivationRequestCode(deviceFingerprint: string, companyName: string): string {
  const payload = {
    fp: deviceFingerprint,
    company: companyName,
    appVersion: CURRENT_APP_VERSION,
    ts: new Date().toISOString().slice(0, 10),
  };
  return `AXREQ1.${encodeBase64Utf8(JSON.stringify(payload))}`;
}

export function parseAxLicFile(content: string): string {
  const trimmed = cleanTokenText(content);
  if (trimmed.startsWith('AX1.')) return trimmed.replace(/\s+/g, '');
  try {
    const parsed = JSON.parse(trimmed) as { token?: string; rawToken?: string };
    return cleanTokenText(parsed.rawToken || parsed.token || '').replace(/\s+/g, '');
  } catch {
    return trimmed.replace(/\s+/g, '');
  }
}

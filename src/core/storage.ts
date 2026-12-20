import { getBundledPublicKeyPem } from './licensing';
import { createInitialErpState } from './seed';
import type { BackupRecord, ErpState } from './types';

const STORAGE_KEY = 'axion_erp_atlas_state_v2';

export function computeChecksum(payload: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `CRC32-${hash.toString(16).padStart(8, '0').toUpperCase()}`;
}

export function loadErpState(): ErpState {
  if (typeof window === 'undefined') return createInitialErpState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createInitialErpState();
      saveErpState(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as ErpState;
    if (!parsed || !parsed.schemaVersion || !Array.isArray(parsed.products)) {
      return createInitialErpState();
    }
    if (!parsed.trustedPublicKeyPem) {
      const bundled = getBundledPublicKeyPem();
      if (bundled) {
        return { ...parsed, trustedPublicKeyPem: bundled };
      }
    }
    return parsed;
  } catch {
    return createInitialErpState();
  }
}

export function saveErpState(state: ErpState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function createBackupBundle(state: ErpState, note: string): {
  bundleJson: string;
  record: BackupRecord;
} {
  const dataJson = JSON.stringify(state);
  const checksum = computeChecksum(dataJson);
  const envelope = {
    format: 'AXION_ERP_BACKUP_V1',
    schemaVersion: state.schemaVersion,
    createdAt: new Date().toISOString(),
    checksum,
    data: state,
  };
  const bundleJson = JSON.stringify(envelope, null, 2);
  const record: BackupRecord = {
    id: `bkp_${Date.now().toString(36)}`,
    fileName: `atlas_erp_backup_${new Date().toISOString().slice(0, 10)}.axbkp.json`,
    createdAt: envelope.createdAt,
    sizeBytes: bundleJson.length,
    checksum,
    note: note || 'نسخة احتياطية يدوية',
  };
  return { bundleJson, record };
}

export function validateAndParseBackup(
  rawJson: string
): { valid: true; state: ErpState } | { valid: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as {
      format?: string;
      checksum?: string;
      data?: ErpState;
    };
    if (parsed.format !== 'AXION_ERP_BACKUP_V1' || !parsed.data || !parsed.checksum) {
      return { valid: false, error: 'تنسيق ملف النسخة الاحتياطية غير مدعوم' };
    }
    const expectedChecksum = computeChecksum(JSON.stringify(parsed.data));
    if (expectedChecksum !== parsed.checksum) {
      return { valid: false, error: 'فشل التحقق من سلامة النسخة (Checksum mismatch)' };
    }
    if (!Array.isArray(parsed.data.products) || !Array.isArray(parsed.data.journalEntries)) {
      return { valid: false, error: 'ملف النسخة تالف أو يفتقد الجداول الأساسية' };
    }
    return { valid: true, state: parsed.data };
  } catch {
    return { valid: false, error: 'تعذر قراءة ملف النسخة الاحتياطية (JSON غير صالح)' };
  }
}

export function exportCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  // UTF-8 BOM for proper Arabic display in Microsoft Excel
  const csvContent =
    '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

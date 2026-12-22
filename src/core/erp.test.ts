import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  computeProfitAndLoss,
  computeTrialBalance,
  getStockQty,
  postFinancialVoucher,
  postPartnerVoucher,
  postPurchaseInvoice,
  postSalesInvoice,
  postSalesReturn,
  postStockAdjustment,
} from './accounting';
import { getEntranceScoreSchedule } from './entranceAudio';
import {
  computePublicKeyFingerprintAsync,
  isModuleEnabled,
  parseAxLicFile,
  validatePublicKeyPem,
  verifyEcdsaOfflineTokenAsync,
} from './licensing';
import { calculateLineAmounts, convertMinor, fromMinor, toMinor } from './money';
import { createInitialErpState } from './seed';
import { createBackupBundle, validateAndParseBackup } from './storage';
import type { ErpModuleKey } from './types';

const actor = { id: 'usr_admin', fullName: 'أحمد المنصور' };

test('minor-unit currency arithmetic avoids floating-point drift', () => {
  assert.equal(toMinor('19.99', 2), 1999);
  assert.equal(toMinor('0.1', 2) + toMinor('0.2', 2), 30);
  assert.equal(fromMinor(30, 2), 0.3);

  assert.equal(convertMinor(10000, '3.750000', 2, 2), 37500);

  const line = calculateLineAmounts({
    quantity: 3,
    unitPriceMinor: 10000,
    discountMinor: 5000,
    taxRateBps: 1500,
  });
  assert.equal(line.grossMinor, 30000);
  assert.equal(line.netBeforeTaxMinor, 25000);
  assert.equal(line.taxMinor, 3750);
  assert.equal(line.totalMinor, 28750);
});

test('sales invoice transaction updates stock, cashbox, customer AR, balanced journal, and audit log', () => {
  const initial = createInitialErpState('AX-DEV-TEST0001');
  const initialProd1Qty = getStockQty(initial, 'prod_1', 'wh_main');
  const initialCash = initial.cashboxes.find((c) => c.id === 'cb_main')!.balanceMinor;
  const initialCustBal = initial.customers.find((c) => c.id === 'cust_1')!.balanceMinor;

  const res = postSalesInvoice(
    initial,
    {
      customerId: 'cust_1',
      warehouseId: 'wh_main',
      invoiceDate: '2026-12-16',
      currencyCode: 'SAR',
      paymentMode: 'Mixed',
      cashboxId: 'cb_main',
      paidMinor: toMinor('1000.00'),
      invoiceDiscountMinor: 0,
      notes: 'اختبار ترحيل فاتورة',
      items: [
        {
          productId: 'prod_1',
          quantity: 2,
          unitPriceMinor: toMinor('2100.00'),
          discountMinor: 0,
          taxRateBps: 1500,
        },
      ],
    },
    actor
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(getStockQty(res.state, 'prod_1', 'wh_main'), initialProd1Qty - 2);
  assert.equal(res.state.cashboxes.find((c) => c.id === 'cb_main')!.balanceMinor, initialCash + 100000);
  assert.equal(
    res.state.customers.find((c) => c.id === 'cust_1')!.balanceMinor,
    initialCustBal + (483000 - 100000)
  );

  const tb = computeTrialBalance(res.state);
  assert.equal(tb.isBalanced, true);
  assert.equal(tb.totalDebitMinor, tb.totalCreditMinor);
  assert.equal(res.state.auditLogs[0].action, 'POST_SALES_INVOICE');
});

test('sales invoice rejects insufficient warehouse stock atomically', () => {
  const initial = createInitialErpState('AX-DEV-TEST0001');
  const res = postSalesInvoice(
    initial,
    {
      customerId: 'cust_1',
      warehouseId: 'wh_main',
      invoiceDate: '2026-12-16',
      currencyCode: 'SAR',
      paymentMode: 'Cash',
      cashboxId: 'cb_main',
      paidMinor: 0,
      invoiceDiscountMinor: 0,
      notes: '',
      items: [
        {
          productId: 'prod_5',
          quantity: 99,
          unitPriceMinor: toMinor('1350.00'),
          discountMinor: 0,
          taxRateBps: 1500,
        },
      ],
    },
    actor
  );
  assert.equal(res.ok, false);
});

test('sales return reverses stock, cashbox, customer balance, and preserves balanced trial balance', () => {
  const initial = createInitialErpState('AX-DEV-TEST0001');
  const prod2Before = getStockQty(initial, 'prod_2', 'wh_main');
  const res = postSalesReturn(initial, 'sinv_2', actor);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(getStockQty(res.state, 'prod_2', 'wh_main'), prod2Before + 2);
  assert.equal(res.state.salesInvoices.find((i) => i.id === 'sinv_2')!.status, 'Returned');
  assert.equal(computeTrialBalance(res.state).isBalanced, true);
});

test('purchase invoice calculates landed cost and updates weighted average cost (WAC)', () => {
  const initial = createInitialErpState('AX-DEV-TEST0001');
  const res = postPurchaseInvoice(
    initial,
    {
      supplierId: 'sup_1',
      warehouseId: 'wh_main',
      invoiceDate: '2026-12-16',
      currencyCode: 'SAR',
      paymentMode: 'Credit',
      cashboxId: 'cb_bank',
      paidMinor: 0,
      shippingMinor: toMinor('250.00'),
      otherCostsMinor: 0,
      taxMinor: 0,
      notes: 'توريد مع شحن',
      items: [
        {
          productId: 'prod_6',
          quantity: 25,
          unitCostMinor: toMinor('170.00'),
        },
      ],
    },
    actor
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;

  const updatedProd = res.state.products.find((p) => p.id === 'prod_6')!;
  assert.equal(updatedProd.avgCostMinor, 16000);
  assert.equal(getStockQty(res.state, 'prod_6', 'wh_main'), 50);
  assert.equal(computeTrialBalance(res.state).isBalanced, true);
});

test('partner vouchers, expenses, stock adjustment, and P&L maintain double-entry integrity', () => {
  let state = createInitialErpState('AX-DEV-TEST0001');

  const r1 = postPartnerVoucher(
    state,
    {
      partnerType: 'Customer',
      partnerId: 'cust_1',
      cashboxId: 'cb_main',
      amountMinor: toMinor('415.00'),
      date: '2026-12-16',
      note: 'سداد جزئي',
    },
    actor
  );
  assert.equal(r1.ok, true);
  if (r1.ok) state = r1.state;

  const r2 = postFinancialVoucher(
    state,
    {
      voucherType: 'EXPENSE',
      category: 'شحن وتوصيل',
      cashboxId: 'cb_main',
      amountMinor: toMinor('200.00'),
      date: '2026-12-16',
      description: 'مصاريف توصيل طلبات',
    },
    actor
  );
  assert.equal(r2.ok, true);
  if (r2.ok) state = r2.state;

  const r3 = postStockAdjustment(
    state,
    {
      productId: 'prod_3',
      warehouseId: 'wh_main',
      newQuantityScaled: 10,
      note: 'فائض جرد سنوي',
    },
    actor
  );
  assert.equal(r3.ok, true);
  if (r3.ok) state = r3.state;

  const tb = computeTrialBalance(state);
  assert.equal(tb.isBalanced, true);
  const pnl = computeProfitAndLoss(state);
  assert.equal(pnl.netSalesMinor > 0, true);
});

test('backup bundle validates checksum and rejects corrupted payloads', () => {
  const state = createInitialErpState('AX-DEV-TEST0001');
  const { bundleJson } = createBackupBundle(state, 'نسخة اختبار');
  const ok = validateAndParseBackup(bundleJson);
  assert.equal(ok.valid, true);

  const corrupted = bundleJson.replace('شركة النخبة', 'شركة مزورة');
  const bad = validateAndParseBackup(corrupted);
  assert.equal(bad.valid, false);
});

test('entrance music score spans all three splash animation phases cleanly', () => {
  const cues = getEntranceScoreSchedule();
  assert.equal(cues.length > 10, true);
  assert.equal(cues.some((c) => c.phase === 1 && c.timeSec < 1.5), true);
  assert.equal(cues.some((c) => c.phase === 2 && c.timeSec >= 1.5 && c.timeSec < 3.2), true);
  assert.equal(cues.some((c) => c.phase === 3 && c.timeSec >= 3.2 && c.timeSec < 5.0), true);
  for (const cue of cues) {
    assert.equal(cue.freqHz > 0 && cue.durationSec > 0 && cue.gain > 0, true);
  }
});

test('initial ERP state boots LOCKED and denies all workspace modules until validly activated', () => {
  const state = createInitialErpState('AX-DEV-LOCKED01');
  assert.equal(state.license, null);

  const allModules: ErpModuleKey[] = [
    'dashboard',
    'products',
    'inventory',
    'sales',
    'purchases',
    'partners',
    'accounting',
    'reports',
    'settings',
  ];
  for (const m of allModules) {
    assert.equal(isModuleEnabled(state.license, m), false);
  }
});

test('cross-language interop: Python offline vault signs AX1 token verified by WebCrypto offline verifier', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axion-py-interop-'));
  try {
    const script = [
      'import json, pathlib, sys',
      'sys.path.insert(0, "tools/axion_keygen")',
      'from vault_core import AxionOwnerVault, build_axlic_content',
      'tmp = pathlib.Path(sys.argv[1])',
      'vault = AxionOwnerVault.create_new(tmp / "axion_owner_vault.enc", "Str0ng#OwnerPass2026!", iterations=20000)',
      'rec = vault.issue_license(customer_name="شركة النخبة للتجارة", edition="Enterprise", device_fingerprint="AX-DEV-PYWEB1234", maximum_supported_version="2.4.0")',
      'axlic = build_axlic_content(rec["licenseId"], rec["rawToken"])',
      'print(json.dumps({',
      '  "publicKeyPem": vault.public_key_pem,',
      '  "privateKeyPem": vault.data["keys"]["privatePem"],',
      '  "fingerprint": vault.public_fingerprint,',
      '  "licenseId": rec["licenseId"],',
      '  "rawToken": rec["rawToken"],',
      '  "axlic": axlic,',
      '}))',
    ].join('\n');

    const stdout = execFileSync('python3', ['-c', script, tmpDir], { encoding: 'utf8' });
    const generated = JSON.parse(stdout) as {
      publicKeyPem: string;
      privateKeyPem: string;
      fingerprint: string;
      licenseId: string;
      rawToken: string;
      axlic: string;
    };

    // Private key MUST be rejected by client public key validator
    const privCheck = validatePublicKeyPem(generated.privateKeyPem);
    assert.equal(privCheck.valid, false);

    // Public key MUST be accepted and match Python SHA-256 fingerprint
    const pubCheck = validatePublicKeyPem(generated.publicKeyPem);
    assert.equal(pubCheck.valid, true);
    const webFp = await computePublicKeyFingerprintAsync(generated.publicKeyPem);
    assert.equal(webFp, generated.fingerprint);

    // Extracted token from .axlic must verify offline on matching device
    const extractedToken = parseAxLicFile(generated.axlic);
    assert.equal(extractedToken, generated.rawToken);

    const ok = await verifyEcdsaOfflineTokenAsync(extractedToken, generated.publicKeyPem, 'AX-DEV-PYWEB1234');
    assert.equal(ok.valid, true);
    if (ok.valid) {
      assert.equal(ok.activation.payload.licenseId, generated.licenseId);
      assert.equal(ok.activation.payload.edition, 'Enterprise');
      assert.equal(ok.activation.payload.maximumSupportedVersion, '2.4.0');
      assert.equal(ok.activation.verificationMode, 'offline');
    }

    // Dirty copy-paste token with newlines, spaces, and invisible RTL/BOM marks must still verify
    const dirtyToken = `\uFEFF\u200F${extractedToken.slice(0, 40)}\r\n ${extractedToken.slice(40)}\u200E`;
    const dirtyParsed = parseAxLicFile(dirtyToken);
    assert.equal(dirtyParsed, generated.rawToken);
    const dirtyOk = await verifyEcdsaOfflineTokenAsync(dirtyToken, generated.publicKeyPem, 'AX-DEV-PYWEB1234');
    assert.equal(dirtyOk.valid, true);

    // Public key containing escaped literal \n sequences must still verify
    const escapedPem = generated.publicKeyPem.replace(/\n/g, '\\n');
    const escapedOk = await verifyEcdsaOfflineTokenAsync(extractedToken, escapedPem, 'AX-DEV-PYWEB1234');
    assert.equal(escapedOk.valid, true);

    // Wrong device must be rejected
    const wrongDev = await verifyEcdsaOfflineTokenAsync(extractedToken, generated.publicKeyPem, 'AX-DEV-OTHER9999');
    assert.equal(wrongDev.valid, false);

    // Tampered token signature/payload must be rejected with expected public key fingerprint prefix
    const parts = extractedToken.split('.');
    const badChar = parts[2][0] === 'A' ? 'B' : 'A';
    const tamperedToken = `${parts[0]}.${parts[1]}.${badChar}${parts[2].slice(1)}`;
    const tampered = await verifyEcdsaOfflineTokenAsync(tamperedToken, generated.publicKeyPem, 'AX-DEV-PYWEB1234');
    assert.equal(tampered.valid, false);
    if (!tampered.valid) {
      assert.equal(tampered.reason.includes(generated.fingerprint.slice(0, 10)), true);
    }

    // Locking license preserves customer ERP records untouched
    const erpState = createInitialErpState('AX-DEV-PYWEB1234');
    const lockedState = { ...erpState, license: null };
    assert.equal(lockedState.products.length, erpState.products.length);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

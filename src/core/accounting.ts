import { calculateLineAmounts, convertMinor } from './money';
import type {
  AuditLog,
  CurrencySetting,
  ErpState,
  FinancialVoucher,
  JournalEntry,
  JournalEntryLine,
  NumberingSequence,
  PaymentMode,
  PurchaseInvoice,
  PurchaseInvoiceItem,
  SalesInvoice,
  SalesInvoiceItem,
  StockMovement,
  User,
} from './types';

export type ActionResult<T = ErpState> =
  | { ok: true; state: T; createdId?: string; docNumber?: string }
  | { ok: false; error: string };

function nextSequenceNumber(
  sequences: NumberingSequence[],
  docType: NumberingSequence['docType']
): { docNumber: string; updatedSequences: NumberingSequence[] } {
  const seq = sequences.find((s) => s.docType === docType);
  if (!seq) {
    const fallback = `${docType}-${String(Date.now()).slice(-6)}`;
    return { docNumber: fallback, updatedSequences: sequences };
  }
  const numStr = String(seq.nextNumber).padStart(seq.padding, '0');
  const docNumber = `${seq.prefix}-${numStr}`;
  const updatedSequences = sequences.map((s) =>
    s.docType === docType ? { ...s, nextNumber: s.nextNumber + 1 } : s
  );
  return { docNumber, updatedSequences };
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function appendAudit(
  logs: AuditLog[],
  actor: Pick<User, 'id' | 'fullName'>,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  oldValue?: string,
  newValue?: string
): AuditLog[] {
  const entry: AuditLog = {
    id: uid('aud'),
    userId: actor.id,
    userName: actor.fullName,
    action,
    entityType,
    entityId,
    summary,
    oldValue,
    newValue,
    createdAt: new Date().toISOString(),
  };
  return [entry, ...logs];
}

export function getCurrency(currencies: CurrencySetting[], code: string): CurrencySetting {
  return (
    currencies.find((c) => c.code === code) ||
    currencies.find((c) => c.isBase) || {
      code: 'SAR',
      nameAr: 'ريال سعودي',
      nameEn: 'Saudi Riyal',
      symbol: 'SAR',
      decimals: 2,
      exchangeRateToBase: '1.000000',
      isBase: true,
    }
  );
}

export function getStockQty(state: ErpState, productId: string, warehouseId?: string): number {
  return state.stockBalances
    .filter((b) => b.productId === productId && (!warehouseId || b.warehouseId === warehouseId))
    .reduce((acc, b) => acc + b.quantityScaled, 0);
}

function setStockDelta(
  balances: ErpState['stockBalances'],
  productId: string,
  warehouseId: string,
  deltaScaled: number
): ErpState['stockBalances'] {
  const idx = balances.findIndex((b) => b.productId === productId && b.warehouseId === warehouseId);
  if (idx === -1) {
    return [...balances, { productId, warehouseId, quantityScaled: deltaScaled }];
  }
  return balances.map((b, i) =>
    i === idx ? { ...b, quantityScaled: b.quantityScaled + deltaScaled } : b
  );
}

function buildBalancedJournalEntry(params: {
  id: string;
  entryNumber: string;
  date: string;
  referenceType: string;
  referenceId: string;
  description: string;
  lines: JournalEntryLine[];
  actorName: string;
}): JournalEntry {
  const filtered = params.lines.filter((l) => l.debitMinor > 0 || l.creditMinor > 0);
  const totalDebitMinor = filtered.reduce((s, l) => s + l.debitMinor, 0);
  const totalCreditMinor = filtered.reduce((s, l) => s + l.creditMinor, 0);
  if (totalDebitMinor !== totalCreditMinor) {
    throw new Error(
      `Unbalanced journal entry (${params.entryNumber}): Debit ${totalDebitMinor} != Credit ${totalCreditMinor}`
    );
  }
  return {
    id: params.id,
    entryNumber: params.entryNumber,
    date: params.date,
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    description: params.description,
    lines: filtered,
    totalDebitMinor,
    totalCreditMinor,
    createdBy: params.actorName,
    createdAt: new Date().toISOString(),
  };
}

export interface CreateSaleInput {
  customerId: string | null;
  warehouseId: string;
  invoiceDate: string;
  currencyCode: string;
  paymentMode: PaymentMode;
  cashboxId: string;
  paidMinor: number;
  invoiceDiscountMinor: number;
  notes: string;
  asQuotation?: boolean;
  items: {
    productId: string;
    quantity: number;
    useAltUnit?: boolean;
    unitPriceMinor: number;
    discountMinor: number;
    taxRateBps: number;
  }[];
}

/**
 * Transactional Sales Invoice Posting (Section 6.2):
 * 1. Validate invoice & lines
 * 2. Validate stock availability in target warehouse
 * 3. Compute COGS using product Weighted Average Cost
 * 4. Post StockMovements & decrement StockBalances
 * 5. Update Customer Receivables if unpaidMinor > 0
 * 6. Post CashTransaction & increment Cashbox if paidMinor > 0
 * 7. Post balanced double-entry JournalEntry
 * 8. Persist immutable SalesInvoice & AuditLog
 */
export function postSalesInvoice(
  state: ErpState,
  input: CreateSaleInput,
  actor: Pick<User, 'id' | 'fullName'>
): ActionResult {
  if (!input.items.length) {
    return { ok: false, error: 'يجب إضافة صنف واحد على الأقل للفاتورة' };
  }
  const warehouse = state.warehouses.find((w) => w.id === input.warehouseId);
  if (!warehouse) {
    return { ok: false, error: 'المستودع المحدد غير موجود' };
  }
  const currency = getCurrency(state.currencies, input.currencyCode);
  const baseCurrency = state.currencies.find((c) => c.isBase) || currency;

  const builtItems: SalesInvoiceItem[] = [];
  const requestedByProduct = new Map<string, number>();

  for (const line of input.items) {
    if (line.quantity <= 0) {
      return { ok: false, error: 'الكمية يجب أن تكون أكبر من صفر' };
    }
    const product = state.products.find((p) => p.id === line.productId);
    if (!product) {
      return { ok: false, error: 'تم اختيار منتج غير موجود' };
    }
    const unitScale = line.useAltUnit && product.altUnitScale > 1 ? product.altUnitScale : 1;
    const unitName = line.useAltUnit && product.altUnit ? product.altUnit : product.baseUnit;
    const scaledQty = line.quantity * unitScale;
    requestedByProduct.set(product.id, (requestedByProduct.get(product.id) || 0) + scaledQty);

    const amounts = calculateLineAmounts({
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
      discountMinor: line.discountMinor,
      taxRateBps: line.taxRateBps,
    });

    // COGS in base currency minor units
    const costBaseMinor = scaledQty * product.avgCostMinor;

    builtItems.push({
      id: uid('sii'),
      productId: product.id,
      productName: product.nameAr,
      sku: product.sku,
      quantity: line.quantity,
      unitScale,
      unitName,
      unitPriceMinor: line.unitPriceMinor,
      discountMinor: line.discountMinor,
      taxRateBps: line.taxRateBps,
      taxMinor: amounts.taxMinor,
      costMinor: costBaseMinor,
      totalMinor: amounts.totalMinor,
    });
  }

  // Stock check (skip only for Quotation)
  if (!input.asQuotation) {
    for (const [productId, reqQty] of requestedByProduct.entries()) {
      const avail = getStockQty(state, productId, input.warehouseId);
      if (avail < reqQty) {
        const prod = state.products.find((p) => p.id === productId);
        return {
          ok: false,
          error: `الرصيد غير كافٍ للصنف "${prod?.nameAr || productId}" (المتاح: ${avail}، المطلوب: ${reqQty})`,
        };
      }
    }
  }

  const linesSubtotal = builtItems.reduce((s, i) => s + i.quantity * i.unitPriceMinor - i.discountMinor, 0);
  const linesTax = builtItems.reduce((s, i) => s + i.taxMinor, 0);
  const invoiceDiscountMinor = Math.min(Math.max(0, input.invoiceDiscountMinor), linesSubtotal);
  const netSubtotalMinor = linesSubtotal - invoiceDiscountMinor;
  const totalMinor = netSubtotalMinor + linesTax;
  const totalCogsBaseMinor = builtItems.reduce((s, i) => s + i.costMinor, 0);

  let paidMinor = 0;
  if (!input.asQuotation) {
    if (input.paymentMode === 'Cash') paidMinor = totalMinor;
    else if (input.paymentMode === 'Credit') paidMinor = 0;
    else paidMinor = Math.min(totalMinor, Math.max(0, input.paidMinor));
  }
  const remainingMinor = totalMinor - paidMinor;

  if (!input.asQuotation && remainingMinor > 0 && !input.customerId) {
    return { ok: false, error: 'يجب تحديد العميل للفاتورة الآجلة أو المختلطة' };
  }

  const customer = input.customerId ? state.customers.find((c) => c.id === input.customerId) : null;
  const customerName = customer ? customer.name : 'عميل نقدي';

  const seqType = input.asQuotation ? 'QUOTATION' : 'SALES';
  const { docNumber: invoiceNumber, updatedSequences: seq1 } = nextSequenceNumber(state.sequences, seqType);
  const invoiceId = uid('sinv');

  const newInvoice: SalesInvoice = {
    id: invoiceId,
    invoiceNumber,
    customerId: input.customerId,
    customerName,
    warehouseId: input.warehouseId,
    invoiceDate: input.invoiceDate,
    currencyCode: currency.code,
    exchangeRate: currency.exchangeRateToBase,
    paymentMode: input.paymentMode,
    cashboxId: input.cashboxId,
    subtotalMinor: linesSubtotal,
    discountMinor: invoiceDiscountMinor,
    taxMinor: linesTax,
    totalMinor,
    paidMinor,
    remainingMinor,
    cogsMinor: totalCogsBaseMinor,
    status: input.asQuotation ? 'Quotation' : 'Posted',
    items: builtItems,
    notes: input.notes,
    createdBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  if (input.asQuotation) {
    return {
      ok: true,
      createdId: invoiceId,
      docNumber: invoiceNumber,
      state: {
        ...state,
        sequences: seq1,
        salesInvoices: [newInvoice, ...state.salesInvoices],
        auditLogs: appendAudit(
          state.auditLogs,
          actor,
          'CREATE_QUOTATION',
          'SalesInvoice',
          invoiceId,
          `إنشاء عرض سعر ${invoiceNumber} بقيمة ${totalMinor / Math.pow(10, currency.decimals)} ${currency.code}`
        ),
      },
    };
  }

  // Apply transactional inventory, customer, cashbox, journal mutations
  let nextBalances = state.stockBalances;
  const newMovements: StockMovement[] = [];
  const nowIso = new Date().toISOString();

  for (const item of builtItems) {
    const scaled = item.quantity * item.unitScale;
    nextBalances = setStockDelta(nextBalances, item.productId, input.warehouseId, -scaled);
    newMovements.push({
      id: uid('sm'),
      productId: item.productId,
      warehouseId: input.warehouseId,
      movementType: 'OUT',
      quantityScaled: scaled,
      unitScale: item.unitScale,
      costMinor: item.costMinor,
      referenceType: 'SalesInvoice',
      referenceId: invoiceId,
      note: `صرف مبيعات فاتورة ${invoiceNumber}`,
      createdAt: nowIso,
    });
  }

  const nextProducts = state.products.map((p) =>
    requestedByProduct.has(p.id) ? { ...p, lastMovedAt: nowIso, updatedAt: nowIso } : p
  );

  // Update customer AR balance in base currency minor units
  const remainingBaseMinor = convertMinor(
    remainingMinor,
    currency.exchangeRateToBase,
    currency.decimals,
    baseCurrency.decimals
  );
  const nextCustomers = state.customers.map((c) =>
    c.id === input.customerId ? { ...c, balanceMinor: c.balanceMinor + remainingBaseMinor } : c
  );

  const nextPartnerTxs = [...state.partnerTransactions];
  if (input.customerId) {
    nextPartnerTxs.unshift({
      id: uid('ptx'),
      partnerType: 'Customer',
      partnerId: input.customerId,
      voucherNumber: invoiceNumber,
      txType: 'INVOICE',
      amountMinor: remainingBaseMinor,
      currencyCode: baseCurrency.code,
      exchangeRate: '1.000000',
      referenceId: invoiceId,
      note: `فاتورة مبيعات ${invoiceNumber}`,
      date: input.invoiceDate,
    });
  }

  const paidBaseMinor = convertMinor(
    paidMinor,
    currency.exchangeRateToBase,
    currency.decimals,
    baseCurrency.decimals
  );
  const nextCashboxes = state.cashboxes.map((cb) =>
    cb.id === input.cashboxId && paidMinor > 0
      ? { ...cb, balanceMinor: cb.balanceMinor + paidBaseMinor }
      : cb
  );

  const nextCashTxs = [...state.cashTransactions];
  if (paidMinor > 0) {
    nextCashTxs.unshift({
      id: uid('ctx'),
      cashboxId: input.cashboxId,
      transactionType: 'IN',
      category: 'SALE',
      referenceType: 'SalesInvoice',
      referenceId: invoiceId,
      amountMinor: paidBaseMinor,
      currencyCode: baseCurrency.code,
      exchangeRate: '1.000000',
      transactionDate: input.invoiceDate,
      description: `مقبوضات فاتورة مبيعات ${invoiceNumber}`,
    });
  }

  // Convert revenue & tax to base currency ensuring exact debit=credit balance
  const totalBaseMinor = paidBaseMinor + remainingBaseMinor;
  const taxBaseMinor = convertMinor(
    linesTax,
    currency.exchangeRateToBase,
    currency.decimals,
    baseCurrency.decimals
  );
  const revenueBaseMinor = totalBaseMinor - taxBaseMinor;

  const { docNumber: jeNumber, updatedSequences: seq2 } = nextSequenceNumber(seq1, 'JOURNAL');
  const je = buildBalancedJournalEntry({
    id: uid('je'),
    entryNumber: jeNumber,
    date: input.invoiceDate,
    referenceType: 'SalesInvoice',
    referenceId: invoiceId,
    description: `قيد مبيعات وتكلفة البضاعة المباعة - فاتورة ${invoiceNumber}`,
    actorName: actor.fullName,
    lines: [
      {
        accountCode: '1010',
        accountName: 'الصندوق والبنك',
        debitMinor: paidBaseMinor,
        creditMinor: 0,
        memo: `تحصيل نقدي ${invoiceNumber}`,
      },
      {
        accountCode: '1200',
        accountName: 'ذمم العملاء',
        debitMinor: remainingBaseMinor,
        creditMinor: 0,
        memo: `آجل ${customerName}`,
      },
      {
        accountCode: '4000',
        accountName: 'إيرادات المبيعات',
        debitMinor: 0,
        creditMinor: revenueBaseMinor,
        memo: `صافي المبيعات ${invoiceNumber}`,
      },
      {
        accountCode: '2100',
        accountName: 'ضريبة القيمة المضافة المستحقة',
        debitMinor: 0,
        creditMinor: taxBaseMinor,
        memo: `ضريبة ${invoiceNumber}`,
      },
      {
        accountCode: '5000',
        accountName: 'تكلفة البضاعة المباعة',
        debitMinor: totalCogsBaseMinor,
        creditMinor: 0,
        memo: `تكلفة مبيعات ${invoiceNumber}`,
      },
      {
        accountCode: '1300',
        accountName: 'المخزون السلعي',
        debitMinor: 0,
        creditMinor: totalCogsBaseMinor,
        memo: `صرف مخزني ${invoiceNumber}`,
      },
    ],
  });

  return {
    ok: true,
    createdId: invoiceId,
    docNumber: invoiceNumber,
    state: {
      ...state,
      sequences: seq2,
      products: nextProducts,
      stockBalances: nextBalances,
      stockMovements: [...newMovements, ...state.stockMovements],
      customers: nextCustomers,
      partnerTransactions: nextPartnerTxs,
      cashboxes: nextCashboxes,
      cashTransactions: nextCashTxs,
      salesInvoices: [newInvoice, ...state.salesInvoices],
      journalEntries: [je, ...state.journalEntries],
      auditLogs: appendAudit(
        state.auditLogs,
        actor,
        'POST_SALES_INVOICE',
        'SalesInvoice',
        invoiceId,
        `ترحيل فاتورة مبيعات ${invoiceNumber} (${customerName}) بمبلغ ${totalMinor / Math.pow(10, currency.decimals)} ${currency.code}`
      ),
    },
  };
}

/**
 * Reverses a posted sales invoice via a Sales Return (never deletes posted invoices - Sec 6.2).
 */
export function postSalesReturn(
  state: ErpState,
  invoiceId: string,
  actor: Pick<User, 'id' | 'fullName'>
): ActionResult {
  const inv = state.salesInvoices.find((i) => i.id === invoiceId);
  if (!inv) return { ok: false, error: 'الفاتورة غير موجودة' };
  if (inv.status !== 'Posted') {
    return { ok: false, error: 'يمكن إرجاع الفواتير المعتمدة فقط التي لم يتم إرجاعها مسبقاً' };
  }

  const currency = getCurrency(state.currencies, inv.currencyCode);
  const baseCurrency = state.currencies.find((c) => c.isBase) || currency;

  const { docNumber: returnNumber, updatedSequences: seq1 } = nextSequenceNumber(
    state.sequences,
    'RETURN_SALE'
  );
  const { docNumber: jeNumber, updatedSequences: seq2 } = nextSequenceNumber(seq1, 'JOURNAL');

  let nextBalances = state.stockBalances;
  const returnMovements: StockMovement[] = [];
  const nowIso = new Date().toISOString();

  for (const item of inv.items) {
    const scaled = item.quantity * item.unitScale;
    nextBalances = setStockDelta(nextBalances, item.productId, inv.warehouseId, scaled);
    returnMovements.push({
      id: uid('sm'),
      productId: item.productId,
      warehouseId: inv.warehouseId,
      movementType: 'IN',
      quantityScaled: scaled,
      unitScale: item.unitScale,
      costMinor: item.costMinor,
      referenceType: 'SalesReturn',
      referenceId: inv.id,
      note: `مرتجع مبيعات ${returnNumber} عن فاتورة ${inv.invoiceNumber}`,
      createdAt: nowIso,
    });
  }

  const paidBaseMinor = convertMinor(inv.paidMinor, inv.exchangeRate, currency.decimals, baseCurrency.decimals);
  const remainingBaseMinor = convertMinor(
    inv.remainingMinor,
    inv.exchangeRate,
    currency.decimals,
    baseCurrency.decimals
  );
  const totalBaseMinor = paidBaseMinor + remainingBaseMinor;
  const taxBaseMinor = convertMinor(inv.taxMinor, inv.exchangeRate, currency.decimals, baseCurrency.decimals);
  const revenueBaseMinor = totalBaseMinor - taxBaseMinor;

  const nextCustomers = state.customers.map((c) =>
    c.id === inv.customerId ? { ...c, balanceMinor: c.balanceMinor - remainingBaseMinor } : c
  );

  const nextCashboxes = state.cashboxes.map((cb) =>
    cb.id === inv.cashboxId && paidBaseMinor > 0
      ? { ...cb, balanceMinor: cb.balanceMinor - paidBaseMinor }
      : cb
  );

  const nextCashTxs = [...state.cashTransactions];
  if (paidBaseMinor > 0) {
    nextCashTxs.unshift({
      id: uid('ctx'),
      cashboxId: inv.cashboxId,
      transactionType: 'OUT',
      category: 'RETURN',
      referenceType: 'SalesReturn',
      referenceId: inv.id,
      amountMinor: paidBaseMinor,
      currencyCode: baseCurrency.code,
      exchangeRate: '1.000000',
      transactionDate: nowIso.slice(0, 10),
      description: `رد نقدي لمرتجع مبيعات ${returnNumber}`,
    });
  }

  const nextPartnerTxs = [...state.partnerTransactions];
  if (inv.customerId && remainingBaseMinor > 0) {
    nextPartnerTxs.unshift({
      id: uid('ptx'),
      partnerType: 'Customer',
      partnerId: inv.customerId,
      voucherNumber: returnNumber,
      txType: 'RETURN',
      amountMinor: -remainingBaseMinor,
      currencyCode: baseCurrency.code,
      exchangeRate: '1.000000',
      referenceId: inv.id,
      note: `مرتجع فاتورة ${inv.invoiceNumber}`,
      date: nowIso.slice(0, 10),
    });
  }

  const je = buildBalancedJournalEntry({
    id: uid('je'),
    entryNumber: jeNumber,
    date: nowIso.slice(0, 10),
    referenceType: 'SalesReturn',
    referenceId: inv.id,
    description: `قيد عكسي لمرتجع مبيعات ${returnNumber} (فاتورة ${inv.invoiceNumber})`,
    actorName: actor.fullName,
    lines: [
      {
        accountCode: '4010',
        accountName: 'مردودات المبيعات',
        debitMinor: revenueBaseMinor,
        creditMinor: 0,
        memo: `عكس إيراد ${inv.invoiceNumber}`,
      },
      {
        accountCode: '2100',
        accountName: 'ضريبة القيمة المضافة المستحقة',
        debitMinor: taxBaseMinor,
        creditMinor: 0,
        memo: `عكس ضريبة ${inv.invoiceNumber}`,
      },
      {
        accountCode: '1010',
        accountName: 'الصندوق والبنك',
        debitMinor: 0,
        creditMinor: paidBaseMinor,
        memo: `استرداد نقدي ${returnNumber}`,
      },
      {
        accountCode: '1200',
        accountName: 'ذمم العملاء',
        debitMinor: 0,
        creditMinor: remainingBaseMinor,
        memo: `تسوية ذمة العميل ${inv.customerName}`,
      },
      {
        accountCode: '1300',
        accountName: 'المخزون السلعي',
        debitMinor: inv.cogsMinor,
        creditMinor: 0,
        memo: `إعادة بضاعة للمخزون ${returnNumber}`,
      },
      {
        accountCode: '5000',
        accountName: 'تكلفة البضاعة المباعة',
        debitMinor: 0,
        creditMinor: inv.cogsMinor,
        memo: `عكس تكلفة ${inv.invoiceNumber}`,
      },
    ],
  });

  return {
    ok: true,
    docNumber: returnNumber,
    state: {
      ...state,
      sequences: seq2,
      stockBalances: nextBalances,
      stockMovements: [...returnMovements, ...state.stockMovements],
      customers: nextCustomers,
      partnerTransactions: nextPartnerTxs,
      cashboxes: nextCashboxes,
      cashTransactions: nextCashTxs,
      salesInvoices: state.salesInvoices.map((i) =>
        i.id === inv.id ? { ...i, status: 'Returned' } : i
      ),
      journalEntries: [je, ...state.journalEntries],
      auditLogs: appendAudit(
        state.auditLogs,
        actor,
        'POST_SALES_RETURN',
        'SalesInvoice',
        inv.id,
        `اعتماد مرتجع مبيعات ${returnNumber} للفاتورة ${inv.invoiceNumber}`,
        'Posted',
        'Returned'
      ),
    },
  };
}

export interface CreatePurchaseInput {
  supplierId: string;
  warehouseId: string;
  invoiceDate: string;
  currencyCode: string;
  paymentMode: PaymentMode;
  cashboxId: string;
  paidMinor: number;
  shippingMinor: number;
  otherCostsMinor: number;
  taxMinor: number;
  notes: string;
  items: {
    productId: string;
    quantity: number;
    useAltUnit?: boolean;
    unitCostMinor: number;
  }[];
}

/**
 * Posts a Supplier Purchase Invoice with Landed Cost allocation & Weighted Average Cost update.
 */
export function postPurchaseInvoice(
  state: ErpState,
  input: CreatePurchaseInput,
  actor: Pick<User, 'id' | 'fullName'>
): ActionResult {
  if (!input.items.length) return { ok: false, error: 'يجب إضافة صنف واحد على الأقل لفاتورة الشراء' };
  const supplier = state.suppliers.find((s) => s.id === input.supplierId);
  if (!supplier) return { ok: false, error: 'يرجى تحديد المورد' };
  const warehouse = state.warehouses.find((w) => w.id === input.warehouseId);
  if (!warehouse) return { ok: false, error: 'يرجى تحديد المستودع' };

  const currency = getCurrency(state.currencies, input.currencyCode);
  const baseCurrency = state.currencies.find((c) => c.isBase) || currency;

  const subtotalMinor = input.items.reduce((s, i) => s + i.quantity * i.unitCostMinor, 0);
  if (subtotalMinor <= 0) return { ok: false, error: 'إجمالي المشتريات يجب أن يكون أكبر من صفر' };

  const extraCostsMinor = Math.max(0, input.shippingMinor) + Math.max(0, input.otherCostsMinor);
  const totalMinor = subtotalMinor + extraCostsMinor + Math.max(0, input.taxMinor);

  let paidMinor = 0;
  if (input.paymentMode === 'Cash') paidMinor = totalMinor;
  else if (input.paymentMode === 'Credit') paidMinor = 0;
  else paidMinor = Math.min(totalMinor, Math.max(0, input.paidMinor));
  const remainingMinor = totalMinor - paidMinor;

  const { docNumber: invoiceNumber, updatedSequences: seq1 } = nextSequenceNumber(state.sequences, 'PURCHASE');
  const { docNumber: jeNumber, updatedSequences: seq2 } = nextSequenceNumber(seq1, 'JOURNAL');
  const invoiceId = uid('pinv');
  const nowIso = new Date().toISOString();

  let nextBalances = state.stockBalances;
  let nextProducts = [...state.products];
  const newMovements: StockMovement[] = [];
  const builtItems: PurchaseInvoiceItem[] = [];

  for (const line of input.items) {
    const product = nextProducts.find((p) => p.id === line.productId);
    if (!product || line.quantity <= 0) {
      return { ok: false, error: 'بيانات الصنف أو الكمية غير صالحة' };
    }
    const unitScale = line.useAltUnit && product.altUnitScale > 1 ? product.altUnitScale : 1;
    const unitName = line.useAltUnit && product.altUnit ? product.altUnit : product.baseUnit;
    const scaledQty = line.quantity * unitScale;
    const lineRawTotal = line.quantity * line.unitCostMinor;

    // Allocate shipping & other freight costs proportionally by line value
    const allocatedExtra = Math.round((extraCostsMinor * lineRawTotal) / subtotalMinor);
    const lineLandedTotal = lineRawTotal + allocatedExtra;
    const landedTotalBase = convertMinor(
      lineLandedTotal,
      currency.exchangeRateToBase,
      currency.decimals,
      baseCurrency.decimals
    );
    const landedBaseUnitCost = Math.round(landedTotalBase / scaledQty);

    // Weighted Average Cost across all warehouses
    const existingQty = nextBalances
      .filter((b) => b.productId === product.id)
      .reduce((s, b) => s + b.quantityScaled, 0);
    const safeExistingQty = Math.max(0, existingQty);
    const newAvgCost =
      safeExistingQty + scaledQty > 0
        ? Math.round(
            (safeExistingQty * product.avgCostMinor + landedTotalBase) / (safeExistingQty + scaledQty)
          )
        : landedBaseUnitCost;

    nextProducts = nextProducts.map((p) =>
      p.id === product.id
        ? {
            ...p,
            purchasePriceMinor: landedBaseUnitCost,
            avgCostMinor: newAvgCost,
            lastMovedAt: nowIso,
            updatedAt: nowIso,
          }
        : p
    );

    nextBalances = setStockDelta(nextBalances, product.id, input.warehouseId, scaledQty);
    newMovements.push({
      id: uid('sm'),
      productId: product.id,
      warehouseId: input.warehouseId,
      movementType: 'IN',
      quantityScaled: scaledQty,
      unitScale,
      costMinor: landedTotalBase,
      referenceType: 'PurchaseInvoice',
      referenceId: invoiceId,
      note: `توريد مشتريات ${invoiceNumber}`,
      createdAt: nowIso,
    });

    builtItems.push({
      id: uid('pii'),
      productId: product.id,
      productName: product.nameAr,
      sku: product.sku,
      quantity: line.quantity,
      unitScale,
      unitName,
      unitCostMinor: line.unitCostMinor,
      landedUnitCostMinor: landedBaseUnitCost * unitScale,
      totalMinor: lineRawTotal,
    });
  }

  const paidBaseMinor = convertMinor(paidMinor, currency.exchangeRateToBase, currency.decimals, baseCurrency.decimals);
  const remainingBaseMinor = convertMinor(
    remainingMinor,
    currency.exchangeRateToBase,
    currency.decimals,
    baseCurrency.decimals
  );
  const totalBaseMinor = paidBaseMinor + remainingBaseMinor;
  const taxBaseMinor = convertMinor(
    Math.max(0, input.taxMinor),
    currency.exchangeRateToBase,
    currency.decimals,
    baseCurrency.decimals
  );
  const inventoryBaseMinor = totalBaseMinor - taxBaseMinor;

  const newPurchase: PurchaseInvoice = {
    id: invoiceId,
    invoiceNumber,
    supplierId: supplier.id,
    supplierName: supplier.name,
    warehouseId: input.warehouseId,
    invoiceDate: input.invoiceDate,
    currencyCode: currency.code,
    exchangeRate: currency.exchangeRateToBase,
    paymentMode: input.paymentMode,
    cashboxId: input.cashboxId,
    subtotalMinor,
    shippingMinor: input.shippingMinor,
    otherCostsMinor: input.otherCostsMinor,
    taxMinor: input.taxMinor,
    totalMinor,
    paidMinor,
    remainingMinor,
    status: 'Posted',
    items: builtItems,
    notes: input.notes,
    createdBy: actor.fullName,
    createdAt: nowIso,
  };

  const nextSuppliers = state.suppliers.map((s) =>
    s.id === supplier.id ? { ...s, balanceMinor: s.balanceMinor + remainingBaseMinor } : s
  );

  const nextPartnerTxs = [...state.partnerTransactions];
  nextPartnerTxs.unshift({
    id: uid('ptx'),
    partnerType: 'Supplier',
    partnerId: supplier.id,
    voucherNumber: invoiceNumber,
    txType: 'INVOICE',
    amountMinor: remainingBaseMinor,
    currencyCode: baseCurrency.code,
    exchangeRate: '1.000000',
    referenceId: invoiceId,
    note: `فاتورة مشتريات ${invoiceNumber}`,
    date: input.invoiceDate,
  });

  const nextCashboxes = state.cashboxes.map((cb) =>
    cb.id === input.cashboxId && paidBaseMinor > 0
      ? { ...cb, balanceMinor: cb.balanceMinor - paidBaseMinor }
      : cb
  );

  const nextCashTxs = [...state.cashTransactions];
  if (paidBaseMinor > 0) {
    nextCashTxs.unshift({
      id: uid('ctx'),
      cashboxId: input.cashboxId,
      transactionType: 'OUT',
      category: 'PURCHASE',
      referenceType: 'PurchaseInvoice',
      referenceId: invoiceId,
      amountMinor: paidBaseMinor,
      currencyCode: baseCurrency.code,
      exchangeRate: '1.000000',
      transactionDate: input.invoiceDate,
      description: `سداد فاتورة مشتريات ${invoiceNumber}`,
    });
  }

  const je = buildBalancedJournalEntry({
    id: uid('je'),
    entryNumber: jeNumber,
    date: input.invoiceDate,
    referenceType: 'PurchaseInvoice',
    referenceId: invoiceId,
    description: `قيد فاتورة مشتريات وتكاليف شحن ${invoiceNumber} - ${supplier.name}`,
    actorName: actor.fullName,
    lines: [
      {
        accountCode: '1300',
        accountName: 'المخزون السلعي',
        debitMinor: inventoryBaseMinor,
        creditMinor: 0,
        memo: `تكلفة فعلية شاملة الشحن ${invoiceNumber}`,
      },
      {
        accountCode: '1400',
        accountName: 'ضريبة المدخلات القابلة للاسترداد',
        debitMinor: taxBaseMinor,
        creditMinor: 0,
        memo: `ضريبة مشتريات ${invoiceNumber}`,
      },
      {
        accountCode: '1010',
        accountName: 'الصندوق والبنك',
        debitMinor: 0,
        creditMinor: paidBaseMinor,
        memo: `دفعة للمورد ${supplier.name}`,
      },
      {
        accountCode: '2000',
        accountName: 'ذمم الموردين',
        debitMinor: 0,
        creditMinor: remainingBaseMinor,
        memo: `آجل للمورد ${supplier.name}`,
      },
    ],
  });

  return {
    ok: true,
    createdId: invoiceId,
    docNumber: invoiceNumber,
    state: {
      ...state,
      sequences: seq2,
      products: nextProducts,
      stockBalances: nextBalances,
      stockMovements: [...newMovements, ...state.stockMovements],
      suppliers: nextSuppliers,
      partnerTransactions: nextPartnerTxs,
      cashboxes: nextCashboxes,
      cashTransactions: nextCashTxs,
      purchaseInvoices: [newPurchase, ...state.purchaseInvoices],
      journalEntries: [je, ...state.journalEntries],
      auditLogs: appendAudit(
        state.auditLogs,
        actor,
        'POST_PURCHASE_INVOICE',
        'PurchaseInvoice',
        invoiceId,
        `ترحيل فاتورة مشتريات ${invoiceNumber} (${supplier.name}) بتكلفة إجمالية ${totalMinor / Math.pow(10, currency.decimals)} ${currency.code}`
      ),
    },
  };
}

export function postPartnerVoucher(
  state: ErpState,
  input: {
    partnerType: 'Customer' | 'Supplier';
    partnerId: string;
    cashboxId: string;
    amountMinor: number;
    date: string;
    note: string;
  },
  actor: Pick<User, 'id' | 'fullName'>
): ActionResult {
  if (input.amountMinor <= 0) return { ok: false, error: 'المبلغ يجب أن يكون أكبر من صفر' };
  const baseCurrency = state.currencies.find((c) => c.isBase) || state.currencies[0];

  if (input.partnerType === 'Customer') {
    const cust = state.customers.find((c) => c.id === input.partnerId);
    if (!cust) return { ok: false, error: 'العميل غير موجود' };
    const { docNumber: vNum, updatedSequences: seq1 } = nextSequenceNumber(state.sequences, 'RECEIPT');
    const { docNumber: jeNum, updatedSequences: seq2 } = nextSequenceNumber(seq1, 'JOURNAL');
    const txId = uid('ptx');

    const je = buildBalancedJournalEntry({
      id: uid('je'),
      entryNumber: jeNum,
      date: input.date,
      referenceType: 'ReceiptVoucher',
      referenceId: txId,
      description: `سند قبض ${vNum} من العميل ${cust.name}`,
      actorName: actor.fullName,
      lines: [
        { accountCode: '1010', accountName: 'الصندوق والبنك', debitMinor: input.amountMinor, creditMinor: 0, memo: vNum },
        { accountCode: '1200', accountName: 'ذمم العملاء', debitMinor: 0, creditMinor: input.amountMinor, memo: cust.name },
      ],
    });

    return {
      ok: true,
      docNumber: vNum,
      state: {
        ...state,
        sequences: seq2,
        customers: state.customers.map((c) =>
          c.id === cust.id ? { ...c, balanceMinor: c.balanceMinor - input.amountMinor } : c
        ),
        cashboxes: state.cashboxes.map((cb) =>
          cb.id === input.cashboxId ? { ...cb, balanceMinor: cb.balanceMinor + input.amountMinor } : cb
        ),
        cashTransactions: [
          {
            id: uid('ctx'),
            cashboxId: input.cashboxId,
            transactionType: 'IN',
            category: 'RECEIPT',
            referenceType: 'ReceiptVoucher',
            referenceId: txId,
            amountMinor: input.amountMinor,
            currencyCode: baseCurrency.code,
            exchangeRate: '1.000000',
            transactionDate: input.date,
            description: `سند قبض ${vNum} - ${cust.name}`,
          },
          ...state.cashTransactions,
        ],
        partnerTransactions: [
          {
            id: txId,
            partnerType: 'Customer',
            partnerId: cust.id,
            voucherNumber: vNum,
            txType: 'RECEIPT',
            amountMinor: -input.amountMinor,
            currencyCode: baseCurrency.code,
            exchangeRate: '1.000000',
            cashboxId: input.cashboxId,
            referenceId: txId,
            note: input.note || `سند قبض ${vNum}`,
            date: input.date,
          },
          ...state.partnerTransactions,
        ],
        journalEntries: [je, ...state.journalEntries],
        auditLogs: appendAudit(
          state.auditLogs,
          actor,
          'POST_RECEIPT_VOUCHER',
          'Customer',
          cust.id,
          `سند قبض ${vNum} من ${cust.name}`
        ),
      },
    };
  } else {
    const sup = state.suppliers.find((s) => s.id === input.partnerId);
    if (!sup) return { ok: false, error: 'المورد غير موجود' };
    const { docNumber: vNum, updatedSequences: seq1 } = nextSequenceNumber(state.sequences, 'PAYMENT');
    const { docNumber: jeNum, updatedSequences: seq2 } = nextSequenceNumber(seq1, 'JOURNAL');
    const txId = uid('ptx');

    const je = buildBalancedJournalEntry({
      id: uid('je'),
      entryNumber: jeNum,
      date: input.date,
      referenceType: 'PaymentVoucher',
      referenceId: txId,
      description: `سند دفع ${vNum} للمورد ${sup.name}`,
      actorName: actor.fullName,
      lines: [
        { accountCode: '2000', accountName: 'ذمم الموردين', debitMinor: input.amountMinor, creditMinor: 0, memo: sup.name },
        { accountCode: '1010', accountName: 'الصندوق والبنك', debitMinor: 0, creditMinor: input.amountMinor, memo: vNum },
      ],
    });

    return {
      ok: true,
      docNumber: vNum,
      state: {
        ...state,
        sequences: seq2,
        suppliers: state.suppliers.map((s) =>
          s.id === sup.id ? { ...s, balanceMinor: s.balanceMinor - input.amountMinor } : s
        ),
        cashboxes: state.cashboxes.map((cb) =>
          cb.id === input.cashboxId ? { ...cb, balanceMinor: cb.balanceMinor - input.amountMinor } : cb
        ),
        cashTransactions: [
          {
            id: uid('ctx'),
            cashboxId: input.cashboxId,
            transactionType: 'OUT',
            category: 'PAYMENT',
            referenceType: 'PaymentVoucher',
            referenceId: txId,
            amountMinor: input.amountMinor,
            currencyCode: baseCurrency.code,
            exchangeRate: '1.000000',
            transactionDate: input.date,
            description: `سند دفع ${vNum} - ${sup.name}`,
          },
          ...state.cashTransactions,
        ],
        partnerTransactions: [
          {
            id: txId,
            partnerType: 'Supplier',
            partnerId: sup.id,
            voucherNumber: vNum,
            txType: 'PAYMENT',
            amountMinor: -input.amountMinor,
            currencyCode: baseCurrency.code,
            exchangeRate: '1.000000',
            cashboxId: input.cashboxId,
            referenceId: txId,
            note: input.note || `سند دفع ${vNum}`,
            date: input.date,
          },
          ...state.partnerTransactions,
        ],
        journalEntries: [je, ...state.journalEntries],
        auditLogs: appendAudit(
          state.auditLogs,
          actor,
          'POST_PAYMENT_VOUCHER',
          'Supplier',
          sup.id,
          `سند دفع ${vNum} للمورد ${sup.name}`
        ),
      },
    };
  }
}

export function postFinancialVoucher(
  state: ErpState,
  input: {
    voucherType: 'EXPENSE' | 'REVENUE' | 'DRAWING';
    category: string;
    cashboxId: string;
    amountMinor: number;
    date: string;
    description: string;
  },
  actor: Pick<User, 'id' | 'fullName'>
): ActionResult {
  if (input.amountMinor <= 0) return { ok: false, error: 'المبلغ يجب أن يكون أكبر من صفر' };
  const baseCurrency = state.currencies.find((c) => c.isBase) || state.currencies[0];
  const { docNumber: jeNum, updatedSequences: seq } = nextSequenceNumber(state.sequences, 'JOURNAL');
  const id = uid('fv');

  const voucher: FinancialVoucher = {
    id,
    voucherType: input.voucherType,
    category: input.category,
    cashboxId: input.cashboxId,
    amountMinor: input.amountMinor,
    currencyCode: baseCurrency.code,
    exchangeRate: '1.000000',
    date: input.date,
    description: input.description,
    createdBy: actor.fullName,
  };

  const isInflow = input.voucherType === 'REVENUE';
  const accountCode =
    input.voucherType === 'EXPENSE' ? '5100' : input.voucherType === 'DRAWING' ? '3100' : '4100';
  const accountName =
    input.voucherType === 'EXPENSE'
      ? 'المصروفات التشغيلية'
      : input.voucherType === 'DRAWING'
      ? 'المسحوبات الشخصية'
      : 'إيرادات أخرى';

  const je = buildBalancedJournalEntry({
    id: uid('je'),
    entryNumber: jeNum,
    date: input.date,
    referenceType: input.voucherType,
    referenceId: id,
    description: `${accountName}: ${input.description || input.category}`,
    actorName: actor.fullName,
    lines: isInflow
      ? [
          { accountCode: '1010', accountName: 'الصندوق والبنك', debitMinor: input.amountMinor, creditMinor: 0, memo: input.category },
          { accountCode, accountName, debitMinor: 0, creditMinor: input.amountMinor, memo: input.description },
        ]
      : [
          { accountCode, accountName, debitMinor: input.amountMinor, creditMinor: 0, memo: input.category },
          { accountCode: '1010', accountName: 'الصندوق والبنك', debitMinor: 0, creditMinor: input.amountMinor, memo: input.description },
        ],
  });

  return {
    ok: true,
    createdId: id,
    state: {
      ...state,
      sequences: seq,
      cashboxes: state.cashboxes.map((cb) =>
        cb.id === input.cashboxId
          ? { ...cb, balanceMinor: cb.balanceMinor + (isInflow ? input.amountMinor : -input.amountMinor) }
          : cb
      ),
      cashTransactions: [
        {
          id: uid('ctx'),
          cashboxId: input.cashboxId,
          transactionType: isInflow ? 'IN' : 'OUT',
          category: input.voucherType,
          referenceType: input.voucherType,
          referenceId: id,
          amountMinor: input.amountMinor,
          currencyCode: baseCurrency.code,
          exchangeRate: '1.000000',
          transactionDate: input.date,
          description: `${input.category} - ${input.description}`,
        },
        ...state.cashTransactions,
      ],
      financialVouchers: [voucher, ...state.financialVouchers],
      journalEntries: [je, ...state.journalEntries],
      auditLogs: appendAudit(
        state.auditLogs,
        actor,
        `POST_${input.voucherType}`,
        'FinancialVoucher',
        id,
        `${accountName}: ${input.category}`
      ),
    },
  };
}

export function postStockAdjustment(
  state: ErpState,
  input: {
    productId: string;
    warehouseId: string;
    newQuantityScaled: number;
    note: string;
  },
  actor: Pick<User, 'id' | 'fullName'>
): ActionResult {
  if (input.newQuantityScaled < 0) return { ok: false, error: 'الكمية لا يمكن أن تكون سالبة' };
  const product = state.products.find((p) => p.id === input.productId);
  if (!product) return { ok: false, error: 'الصنف غير موجود' };
  const currentQty = getStockQty(state, input.productId, input.warehouseId);
  const delta = input.newQuantityScaled - currentQty;
  if (delta === 0) return { ok: false, error: 'الكمية الفعلية مطابقة للرصيد الحالي' };

  const absDelta = Math.abs(delta);
  const costMinor = absDelta * product.avgCostMinor;
  const nowIso = new Date().toISOString();
  const adjId = uid('adj');
  const { docNumber: jeNum, updatedSequences: seq } = nextSequenceNumber(state.sequences, 'JOURNAL');

  const je = buildBalancedJournalEntry({
    id: uid('je'),
    entryNumber: jeNum,
    date: nowIso.slice(0, 10),
    referenceType: 'StockAdjustment',
    referenceId: adjId,
    description: `تسوية جردية للصنف ${product.nameAr} (${delta > 0 ? '+' : ''}${delta})`,
    actorName: actor.fullName,
    lines:
      delta > 0
        ? [
            { accountCode: '1300', accountName: 'المخزون السلعي', debitMinor: costMinor, creditMinor: 0, memo: product.sku },
            { accountCode: '4100', accountName: 'إيرادات أخرى', debitMinor: 0, creditMinor: costMinor, memo: 'فائض جرد' },
          ]
        : [
            { accountCode: '5100', accountName: 'المصروفات التشغيلية', debitMinor: costMinor, creditMinor: 0, memo: 'عجز جرد' },
            { accountCode: '1300', accountName: 'المخزون السلعي', debitMinor: 0, creditMinor: costMinor, memo: product.sku },
          ],
  });

  return {
    ok: true,
    createdId: adjId,
    state: {
      ...state,
      sequences: seq,
      stockBalances: setStockDelta(state.stockBalances, product.id, input.warehouseId, delta),
      stockMovements: [
        {
          id: uid('sm'),
          productId: product.id,
          warehouseId: input.warehouseId,
          movementType: delta > 0 ? 'ADJUST_IN' : 'ADJUST_OUT',
          quantityScaled: absDelta,
          unitScale: 1,
          costMinor,
          referenceType: 'StockAdjustment',
          referenceId: adjId,
          note: input.note || 'تسوية جرد مخزني',
          createdAt: nowIso,
        },
        ...state.stockMovements,
      ],
      journalEntries: [je, ...state.journalEntries],
      auditLogs: appendAudit(
        state.auditLogs,
        actor,
        'STOCK_ADJUSTMENT',
        'Product',
        product.id,
        `تسوية جرد ${product.nameAr} من ${currentQty} إلى ${input.newQuantityScaled}`,
        String(currentQty),
        String(input.newQuantityScaled)
      ),
    },
  };
}

export interface TrialBalanceRow {
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  type: ErpState['accounts'][number]['type'];
  debitMinor: number;
  creditMinor: number;
  netBalanceMinor: number;
}

export function computeTrialBalance(state: ErpState): {
  rows: TrialBalanceRow[];
  totalDebitMinor: number;
  totalCreditMinor: number;
  isBalanced: boolean;
} {
  const map = new Map<string, { debit: number; credit: number }>();
  for (const acc of state.accounts) {
    map.set(acc.code, { debit: 0, credit: 0 });
  }
  for (const je of state.journalEntries) {
    for (const line of je.lines) {
      const cur = map.get(line.accountCode) || { debit: 0, credit: 0 };
      cur.debit += line.debitMinor;
      cur.credit += line.creditMinor;
      map.set(line.accountCode, cur);
    }
  }
  const rows: TrialBalanceRow[] = state.accounts.map((acc) => {
    const totals = map.get(acc.code) || { debit: 0, credit: 0 };
    return {
      accountCode: acc.code,
      accountNameAr: acc.nameAr,
      accountNameEn: acc.nameEn,
      type: acc.type,
      debitMinor: totals.debit,
      creditMinor: totals.credit,
      netBalanceMinor: totals.debit - totals.credit,
    };
  });
  const totalDebitMinor = rows.reduce((s, r) => s + r.debitMinor, 0);
  const totalCreditMinor = rows.reduce((s, r) => s + r.creditMinor, 0);
  return {
    rows,
    totalDebitMinor,
    totalCreditMinor,
    isBalanced: totalDebitMinor === totalCreditMinor,
  };
}

export function computeProfitAndLoss(state: ErpState) {
  const tb = computeTrialBalance(state);
  const getCreditNet = (code: string) => {
    const r = tb.rows.find((x) => x.accountCode === code);
    return r ? r.creditMinor - r.debitMinor : 0;
  };
  const getDebitNet = (code: string) => {
    const r = tb.rows.find((x) => x.accountCode === code);
    return r ? r.debitMinor - r.creditMinor : 0;
  };

  const grossSalesMinor = getCreditNet('4000');
  const salesReturnsMinor = getDebitNet('4010');
  const netSalesMinor = grossSalesMinor - salesReturnsMinor;
  const otherRevenueMinor = getCreditNet('4100');
  const cogsMinor = getDebitNet('5000');
  const grossProfitMinor = netSalesMinor - cogsMinor;
  const operatingExpensesMinor = getDebitNet('5100');
  const netProfitMinor = grossProfitMinor + otherRevenueMinor - operatingExpensesMinor;

  return {
    grossSalesMinor,
    salesReturnsMinor,
    netSalesMinor,
    otherRevenueMinor,
    cogsMinor,
    grossProfitMinor,
    operatingExpensesMinor,
    netProfitMinor,
  };
}

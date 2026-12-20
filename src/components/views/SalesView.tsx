import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileText, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { getCurrency, getStockQty, postSalesInvoice, postSalesReturn } from '../../core/accounting';
import { t } from '../../core/i18n';
import { calculateLineAmounts, convertMinor, formatMoney, fromMinor, toMinor } from '../../core/money';
import type { ErpState, Language, PaymentMode, SalesInvoice, User } from '../../core/types';

interface SalesViewProps {
  state: ErpState;
  lang: Language;
  actor: User;
  onUpdateState: (next: ErpState) => void;
}

interface DraftLine {
  productId: string;
  quantity: number;
  useAltUnit: boolean;
  unitPriceStr: string;
  discountStr: string;
}

export const SalesView: React.FC<SalesViewProps> = ({ state, lang, actor, onUpdateState }) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<'list' | 'new'>('list');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Posted' | 'Quotation' | 'Returned'>('ALL');
  const [previewInvoice, setPreviewInvoice] = useState<SalesInvoice | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Invoice Builder State
  const [customerId, setCustomerId] = useState<string>(state.customers[0]?.id || '');
  const [warehouseId, setWarehouseId] = useState<string>(state.warehouses[0]?.id || 'wh_main');
  const [currencyCode, setCurrencyCode] = useState<string>(state.company.baseCurrency);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [cashboxId, setCashboxId] = useState<string>(state.cashboxes[0]?.id || 'cb_main');
  const [paidAmountStr, setPaidAmountStr] = useState<string>('0');
  const [invoiceDiscountStr, setInvoiceDiscountStr] = useState<string>('0');
  const [invoiceDate, setInvoiceDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState<string>('');
  const [lines, setLines] = useState<DraftLine[]>([
    {
      productId: state.products[0]?.id || '',
      quantity: 1,
      useAltUnit: false,
      unitPriceStr: String(fromMinor(state.products[0]?.salePriceMinor || 0, 2)),
      discountStr: '0',
    },
  ]);

  const activeCurrency = getCurrency(state.currencies, currencyCode);
  const taxRateBps = state.company.defaultTaxRateBps;

  const computedSummary = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const l of lines) {
      const res = calculateLineAmounts({
        quantity: l.quantity,
        unitPriceMinor: toMinor(l.unitPriceStr, activeCurrency.decimals),
        discountMinor: toMinor(l.discountStr, activeCurrency.decimals),
        taxRateBps,
      });
      subtotal += res.netBeforeTaxMinor;
      tax += res.taxMinor;
    }
    const invDisc = toMinor(invoiceDiscountStr, activeCurrency.decimals);
    const total = Math.max(0, subtotal - invDisc) + tax;
    return { subtotal, invDisc, tax, total };
  }, [lines, invoiceDiscountStr, activeCurrency.decimals, taxRateBps]);

  const handleSelectProduct = (idx: number, productId: string) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const baseCur = state.currencies.find((c) => c.isBase) || activeCurrency;
    // Convert base currency sale price to invoice currency if different
    const priceInCur =
      activeCurrency.code === baseCur.code
        ? prod.salePriceMinor
        : Math.round(
            (prod.salePriceMinor * 1) / Math.max(0.0001, Number(activeCurrency.exchangeRateToBase))
          );

    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              productId,
              useAltUnit: false,
              unitPriceStr: String(fromMinor(priceInCur, activeCurrency.decimals)),
            }
          : l
      )
    );
  };

  const handleAddLine = () => {
    const first = state.products[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      {
        productId: first.id,
        quantity: 1,
        useAltUnit: false,
        unitPriceStr: String(fromMinor(first.salePriceMinor, activeCurrency.decimals)),
        discountStr: '0',
      },
    ]);
  };

  const handlePost = (asQuotation: boolean) => {
    setFeedback(null);
    const res = postSalesInvoice(
      state,
      {
        customerId: customerId || null,
        warehouseId,
        invoiceDate,
        currencyCode,
        paymentMode,
        cashboxId,
        paidMinor: toMinor(paidAmountStr, activeCurrency.decimals),
        invoiceDiscountMinor: toMinor(invoiceDiscountStr, activeCurrency.decimals),
        notes,
        asQuotation,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          useAltUnit: l.useAltUnit,
          unitPriceMinor: toMinor(l.unitPriceStr, activeCurrency.decimals),
          discountMinor: toMinor(l.discountStr, activeCurrency.decimals),
          taxRateBps,
        })),
      },
      actor
    );

    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error });
      return;
    }

    onUpdateState(res.state);
    setFeedback({
      ok: true,
      msg: asQuotation
        ? t(lang, `تم حفظ عرض السعر ${res.docNumber} بنجاح.`, `Quotation ${res.docNumber} saved.`)
        : t(
            lang,
            `تم ترحيل الفاتورة ${res.docNumber} وتحديث المخزون والصندوق والقيود المحاسبية.`,
            `Invoice ${res.docNumber} posted with inventory, cashbox, and journal updates.`
          ),
    });
    setSubTab('list');
  };

  const handleReturnInvoice = (invoiceId: string) => {
    setFeedback(null);
    const res = postSalesReturn(state, invoiceId, actor);
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    onUpdateState(res.state);
    setFeedback({
      ok: true,
      msg: t(
        lang,
        `تم اعتماد مرتجع المبيعات ${res.docNumber} وعكس القيود والمخزون.`,
        `Sales return ${res.docNumber} posted and reversed.`
      ),
    });
  };

  const handleConvertQuotation = (qt: SalesInvoice) => {
    const res = postSalesInvoice(
      state,
      {
        customerId: qt.customerId,
        warehouseId: qt.warehouseId,
        invoiceDate: new Date().toISOString().slice(0, 10),
        currencyCode: qt.currencyCode,
        paymentMode: 'Cash',
        cashboxId: qt.cashboxId,
        paidMinor: qt.totalMinor,
        invoiceDiscountMinor: qt.discountMinor,
        notes: `تحويل من عرض سعر ${qt.invoiceNumber}`,
        asQuotation: false,
        items: qt.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          useAltUnit: it.unitScale > 1,
          unitPriceMinor: it.unitPriceMinor,
          discountMinor: it.discountMinor,
          taxRateBps: it.taxRateBps,
        })),
      },
      actor
    );
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    onUpdateState(res.state);
    setFeedback({
      ok: true,
      msg: t(lang, `تم تحويل عرض السعر إلى فاتورة ${res.docNumber}`, `Converted to invoice ${res.docNumber}`),
    });
  };

  const filteredInvoices = state.salesInvoices.filter((inv) =>
    statusFilter === 'ALL' ? true : inv.status === statusFilter
  );

  const dailyPosted = state.salesInvoices.filter((i) => i.status === 'Posted');
  const totalSalesBase = dailyPosted.reduce((s, i) => {
    const cur = getCurrency(state.currencies, i.currencyCode);
    const base = state.currencies.find((c) => c.isBase) || cur;
    return s + convertMinor(i.totalMinor, i.exchangeRate, cur.decimals, base.decimals);
  }, 0);

  return (
    <div className="space-y-5">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t(lang, 'سجل الفواتير وعروض الأسعار', 'Invoices & Quotations')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('new')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'new' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t(lang, 'إصدار فاتورة / عرض سعر', 'New Invoice / Quote')}</span>
          </button>
        </div>

        <div className="text-xs text-slate-600">
          {t(lang, 'إجمالي المبيعات المعتمدة:', 'Total Posted Sales:')}{' '}
          <span className="font-mono-tabular font-bold text-slate-900">
            {formatMoney(totalSalesBase, state.company.baseCurrency, 2, lang)}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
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

      {/* VIEW 1: Invoices Register */}
      {subTab === 'list' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'Posted', 'Quotation', 'Returned'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {st === 'ALL'
                  ? t(lang, 'الكل', 'All')
                  : st === 'Posted'
                  ? t(lang, 'معتمدة', 'Posted')
                  : st === 'Quotation'
                  ? t(lang, 'عروض الأسعار', 'Quotations')
                  : t(lang, 'مرتجعات', 'Returned')}
              </button>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الرقم', 'Number')}</th>
                    <th className="py-3 px-4 text-start font-semibold">{t(lang, 'العميل', 'Customer')}</th>
                    <th className="py-3 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                    <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الدفع', 'Payment')}</th>
                    <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الإجمالي', 'Total')}</th>
                    <th className="py-3 px-4 text-end font-semibold">{t(lang, 'المتبقي', 'Remaining')}</th>
                    <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الحالة', 'Status')}</th>
                    <th className="py-3 px-4 text-end font-semibold">{t(lang, 'إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-tabular font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{inv.customerName}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-500">{inv.invoiceDate}</td>
                      <td className="py-3 px-4 text-slate-600">{inv.paymentMode}</td>
                      <td className="py-3 px-4 text-end font-mono-tabular font-semibold text-slate-900">
                        {formatMoney(inv.totalMinor, inv.currencyCode, 2, lang)}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular text-slate-700">
                        {formatMoney(inv.remainingMinor, inv.currencyCode, 2, lang)}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        <span
                          className={
                            inv.status === 'Posted'
                              ? 'text-emerald-700'
                              : inv.status === 'Returned'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }
                        >
                          {inv.status === 'Posted'
                            ? t(lang, 'معتمدة', 'Posted')
                            : inv.status === 'Returned'
                            ? t(lang, 'مرتجعة', 'Returned')
                            : t(lang, 'عرض سعر', 'Quotation')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end space-x-2 space-x-reverse whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>{t(lang, 'معاينة / طباعة', 'Print')}</span>
                        </button>
                        {inv.status === 'Posted' && (
                          <button
                            type="button"
                            onClick={() => handleReturnInvoice(inv.id)}
                            className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-semibold ms-2"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{t(lang, 'مرتجع', 'Return')}</span>
                          </button>
                        )}
                        {inv.status === 'Quotation' && (
                          <button
                            type="button"
                            onClick={() => handleConvertQuotation(inv)}
                            className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold ms-2"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>{t(lang, 'تحويل لفاتورة', 'Convert to Invoice')}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Invoice & Quotation Builder */}
      {subTab === 'new' && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">{t(lang, 'العميل', 'Customer')}</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="">{t(lang, 'عميل نقدي مباشر', 'Walk-in Cash Customer')}</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">{t(lang, 'المستودع', 'Warehouse')}</label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {state.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isAr ? w.nameAr : w.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">{t(lang, 'العملة', 'Currency')}</label>
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
              >
                {state.currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.exchangeRateToBase})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">{t(lang, 'التاريخ', 'Date')}</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
              />
            </div>
          </div>

          {/* Lines Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-start font-semibold">{t(lang, 'الصنف', 'Product')}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{t(lang, 'الوحدة', 'Unit')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'الكمية', 'Qty')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'سعر الوحدة', 'Unit Price')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'الخصم', 'Discount')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'الإجمالي شامل الضريبة', 'Total (incl. VAT)')}</th>
                  <th className="py-2.5 px-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, idx) => {
                  const prod = state.products.find((p) => p.id === line.productId);
                  const avail = prod ? getStockQty(state, prod.id, warehouseId) : 0;
                  const calc = calculateLineAmounts({
                    quantity: line.quantity,
                    unitPriceMinor: toMinor(line.unitPriceStr, activeCurrency.decimals),
                    discountMinor: toMinor(line.discountStr, activeCurrency.decimals),
                    taxRateBps,
                  });
                  return (
                    <tr key={idx}>
                      <td className="py-2.5 px-3">
                        <select
                          value={line.productId}
                          onChange={(e) => handleSelectProduct(idx, e.target.value)}
                          className="w-full min-w-[200px] rounded border border-slate-200 px-2.5 py-1.5"
                        >
                          {state.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {isAr ? p.nameAr : p.nameEn} ({p.sku})
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono-tabular">
                          {t(lang, 'المتاح بالمستودع:', 'Available:')} {avail} {prod?.baseUnit}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={line.useAltUnit ? 'ALT' : 'BASE'}
                          onChange={(e) => {
                            const useAlt = e.target.value === 'ALT';
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      useAltUnit: useAlt,
                                      unitPriceStr: prod
                                        ? String(
                                            fromMinor(
                                              prod.salePriceMinor * (useAlt ? prod.altUnitScale : 1),
                                              activeCurrency.decimals
                                            )
                                          )
                                        : l.unitPriceStr,
                                    }
                                  : l
                              )
                            );
                          }}
                          className="rounded border border-slate-200 px-2 py-1.5"
                        >
                          <option value="BASE">{prod?.baseUnit || 'حبة'}</option>
                          {prod && prod.altUnitScale > 1 && (
                            <option value="ALT">
                              {prod.altUnit} ({prod.altUnitScale})
                            </option>
                          )}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-end">
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) } : l
                              )
                            )
                          }
                          className="w-20 rounded border border-slate-200 px-2 py-1.5 text-end font-mono-tabular"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-end">
                        <input
                          type="number"
                          step="0.01"
                          value={line.unitPriceStr}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unitPriceStr: e.target.value } : l))
                            )
                          }
                          className="w-28 rounded border border-slate-200 px-2 py-1.5 text-end font-mono-tabular"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-end">
                        <input
                          type="number"
                          step="0.01"
                          value={line.discountStr}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, discountStr: e.target.value } : l))
                            )
                          }
                          className="w-24 rounded border border-slate-200 px-2 py-1.5 text-end font-mono-tabular"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-tabular font-bold text-slate-900">
                        {formatMoney(calc.totalMinor, currencyCode, activeCurrency.decimals, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-end">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove line"
                            className="text-slate-400 hover:text-red-600 p-1"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            onClick={handleAddLine}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t(lang, 'إضافة سطر جديد', 'Add Line Item')}</span>
          </button>

          {/* Payment & Totals Footer */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-3 border-t border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'طريقة الدفع', 'Payment Mode')}</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="Cash">{t(lang, 'نقدية كاملة (Cash)', 'Cash')}</option>
                  <option value="Credit">{t(lang, 'آجل على الحساب (Credit)', 'Credit')}</option>
                  <option value="Mixed">{t(lang, 'مختلطة (دفعة + آجل)', 'Mixed (Partial Cash)')}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الصندوق / البنك', 'Cashbox / Bank')}</label>
                <select
                  value={cashboxId}
                  onChange={(e) => setCashboxId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  {state.cashboxes.map((cb) => (
                    <option key={cb.id} value={cb.id}>
                      {isAr ? cb.nameAr : cb.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              {paymentMode === 'Mixed' && (
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">{t(lang, 'المبلغ المدفوع الآن', 'Paid Amount')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'خصم إضافي على الفاتورة', 'Invoice Discount')}</label>
                <input
                  type="number"
                  step="0.01"
                  value={invoiceDiscountStr}
                  onChange={(e) => setInvoiceDiscountStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="font-semibold text-slate-700">{t(lang, 'ملاحظات الفاتورة', 'Notes')}</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{t(lang, 'المجموع قبل الضريبة:', 'Subtotal:')}</span>
                <span className="font-mono-tabular font-semibold">
                  {formatMoney(computedSummary.subtotal, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t(lang, 'الخصم الإجمالي:', 'Discount:')}</span>
                <span className="font-mono-tabular">
                  {formatMoney(computedSummary.invDisc, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t(lang, `الضريبة (${taxRateBps / 100}%):`, `VAT (${taxRateBps / 100}%):`)}</span>
                <span className="font-mono-tabular font-semibold">
                  {formatMoney(computedSummary.tax, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 border-t border-slate-200 pt-2">
                <span>{t(lang, 'الصافي المستحق:', 'Grand Total:')}</span>
                <span className="font-mono-tabular">
                  {formatMoney(computedSummary.total, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => handlePost(true)}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-4 py-2 font-semibold text-slate-700"
                >
                  {t(lang, 'حفظ كعرض سعر', 'Save as Quotation')}
                </button>
                <button
                  type="button"
                  onClick={() => handlePost(false)}
                  className="rounded-lg px-5 py-2 font-semibold text-white"
                  style={{ backgroundColor: state.branding.primaryColor }}
                >
                  {t(lang, 'اعتماد وترحيل الفاتورة', 'Post Sales Invoice')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Invoice Preview Modal (reflects live White-Label Branding!) */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="no-print flex items-center justify-between px-6 py-3 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-700">
                {t(lang, 'معاينة طباعة المستند', 'Printable Document Preview')} · {previewInvoice.invoiceNumber}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t(lang, 'طباعة / PDF', 'Print / PDF')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoice(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {t(lang, 'إغلاق', 'Close')}
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 text-slate-900">
              <div
                className="flex items-start justify-between border-b-2 pb-4"
                style={{ borderColor: state.branding.primaryColor }}
              >
                <div className="space-y-1">
                  <h2 className="text-xl font-extrabold" style={{ color: state.branding.primaryColor }}>
                    {state.company.companyName}
                  </h2>
                  <p className="text-xs text-slate-500">{state.company.invoiceHeader}</p>
                  <p className="text-xs text-slate-500 font-mono-tabular">
                    {t(lang, 'الرقم الضريبي:', 'VAT #')} {state.company.taxNumber} · {state.company.phone}
                  </p>
                </div>
                <div className="text-end space-y-1">
                  <div className="text-base font-bold font-mono-tabular">{previewInvoice.invoiceNumber}</div>
                  <div className="text-xs text-slate-500 font-mono-tabular">{previewInvoice.invoiceDate}</div>
                  <div className="text-xs font-semibold text-slate-700">{previewInvoice.customerName}</div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-y border-slate-200">
                    <th className="py-2 px-3 text-start">{t(lang, 'الصنف', 'Item')}</th>
                    <th className="py-2 px-3 text-end">{t(lang, 'الكمية', 'Qty')}</th>
                    <th className="py-2 px-3 text-end">{t(lang, 'السعر', 'Price')}</th>
                    <th className="py-2 px-3 text-end">{t(lang, 'الضريبة', 'Tax')}</th>
                    <th className="py-2 px-3 text-end">{t(lang, 'الإجمالي', 'Total')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewInvoice.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 px-3">{it.productName}</td>
                      <td className="py-2 px-3 text-end font-mono-tabular">
                        {it.quantity} {it.unitName}
                      </td>
                      <td className="py-2 px-3 text-end font-mono-tabular">
                        {formatMoney(it.unitPriceMinor, previewInvoice.currencyCode, 2, lang)}
                      </td>
                      <td className="py-2 px-3 text-end font-mono-tabular">
                        {formatMoney(it.taxMinor, previewInvoice.currencyCode, 2, lang)}
                      </td>
                      <td className="py-2 px-3 text-end font-mono-tabular font-semibold">
                        {formatMoney(it.totalMinor, previewInvoice.currencyCode, 2, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-64 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span>{t(lang, 'المجموع:', 'Subtotal:')}</span>
                    <span className="font-mono-tabular">
                      {formatMoney(previewInvoice.subtotalMinor, previewInvoice.currencyCode, 2, lang)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t(lang, 'الضريبة:', 'Tax:')}</span>
                    <span className="font-mono-tabular">
                      {formatMoney(previewInvoice.taxMinor, previewInvoice.currencyCode, 2, lang)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-1.5">
                    <span>{t(lang, 'الإجمالي:', 'Total:')}</span>
                    <span className="font-mono-tabular">
                      {formatMoney(previewInvoice.totalMinor, previewInvoice.currencyCode, 2, lang)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500">
                {state.company.invoiceFooter}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

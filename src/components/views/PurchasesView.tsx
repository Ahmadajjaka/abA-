import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2, Truck } from 'lucide-react';
import { getCurrency, postPurchaseInvoice } from '../../core/accounting';
import { t } from '../../core/i18n';
import { formatMoney, fromMinor, toMinor } from '../../core/money';
import type { ErpState, Language, PaymentMode, User } from '../../core/types';

interface PurchasesViewProps {
  state: ErpState;
  lang: Language;
  actor: User;
  onUpdateState: (next: ErpState) => void;
}

interface PurchaseDraftLine {
  productId: string;
  quantity: number;
  useAltUnit: boolean;
  unitCostStr: string;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({ state, lang, actor, onUpdateState }) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<'list' | 'new'>('list');
  const [supplierId, setSupplierId] = useState(state.suppliers[0]?.id || '');
  const [warehouseId, setWarehouseId] = useState(state.warehouses[0]?.id || 'wh_main');
  const [currencyCode, setCurrencyCode] = useState(state.company.baseCurrency);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Credit');
  const [cashboxId, setCashboxId] = useState(state.cashboxes[1]?.id || state.cashboxes[0]?.id || 'cb_bank');
  const [paidStr, setPaidStr] = useState('0');
  const [shippingStr, setShippingStr] = useState('0');
  const [otherCostsStr, setOtherCostsStr] = useState('0');
  const [taxStr, setTaxStr] = useState('0');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [lines, setLines] = useState<PurchaseDraftLine[]>([
    {
      productId: state.products[0]?.id || '',
      quantity: 5,
      useAltUnit: false,
      unitCostStr: String(fromMinor(state.products[0]?.purchasePriceMinor || 0, 2)),
    },
  ]);

  const activeCurrency = getCurrency(state.currencies, currencyCode);

  const totals = useMemo(() => {
    const subtotal = lines.reduce(
      (s, l) => s + l.quantity * toMinor(l.unitCostStr, activeCurrency.decimals),
      0
    );
    const shipping = toMinor(shippingStr, activeCurrency.decimals);
    const other = toMinor(otherCostsStr, activeCurrency.decimals);
    const tax = toMinor(taxStr, activeCurrency.decimals);
    const total = subtotal + shipping + other + tax;
    return { subtotal, shipping, other, tax, total };
  }, [lines, shippingStr, otherCostsStr, taxStr, activeCurrency.decimals]);

  const handleSubmitPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = postPurchaseInvoice(
      state,
      {
        supplierId,
        warehouseId,
        invoiceDate,
        currencyCode,
        paymentMode,
        cashboxId,
        paidMinor: toMinor(paidStr, activeCurrency.decimals),
        shippingMinor: totals.shipping,
        otherCostsMinor: totals.other,
        taxMinor: totals.tax,
        notes: '',
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          useAltUnit: l.useAltUnit,
          unitCostMinor: toMinor(l.unitCostStr, activeCurrency.decimals),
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
      msg: t(
        lang,
        `تم ترحيل فاتورة المشتريات ${res.docNumber} وتحديث متوسط التكلفة المرجح والمخزون.`,
        `Purchase invoice ${res.docNumber} posted with updated landed cost and WAC.`
      ),
    });
    setSubTab('list');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t(lang, 'سجل فواتير الموردين', 'Supplier Purchases Register')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('new')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'new' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t(lang, 'فاتورة مشتريات وتكاليف شحن', 'New Purchase & Landed Cost')}</span>
          </button>
        </div>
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

      {subTab === 'list' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الرقم', 'Number')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'المورد', 'Supplier')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'قيمة البضاعة', 'Subtotal')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الشحن والمصاريف', 'Freight/Costs')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الإجمالي الفعلي', 'Total Landed')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'المتبقي للمورد', 'Balance Due')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.purchaseInvoices.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-tabular font-bold text-slate-900">{p.invoiceNumber}</td>
                    <td className="py-3 px-4 text-slate-800">{p.supplierName}</td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-500">{p.invoiceDate}</td>
                    <td className="py-3 px-4 text-end font-mono-tabular text-slate-700">
                      {formatMoney(p.subtotalMinor, p.currencyCode, 2, lang)}
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular text-slate-700">
                      {formatMoney(p.shippingMinor + p.otherCostsMinor, p.currencyCode, 2, lang)}
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular font-bold text-slate-900">
                      {formatMoney(p.totalMinor, p.currencyCode, 2, lang)}
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular text-amber-700 font-semibold">
                      {formatMoney(p.remainingMinor, p.currencyCode, 2, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'new' && (
        <form onSubmit={handleSubmitPurchase} className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'المورد', 'Supplier')}</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                required
              >
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'المستودع المستلم', 'Target Warehouse')}</label>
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
              <label className="font-semibold text-slate-700">{t(lang, 'العملة', 'Currency')}</label>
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
              <label className="font-semibold text-slate-700">{t(lang, 'التاريخ', 'Date')}</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-start font-semibold">{t(lang, 'المنتج', 'Product')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'الكمية', 'Qty')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'سعر الشراء للوحدة', 'Unit Cost')}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t(lang, 'التكلفة التقديرية شاملة الشحن', 'Est. Landed Unit')}</th>
                  <th className="py-2.5 px-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, idx) => {
                  const unitMinor = toMinor(line.unitCostStr, activeCurrency.decimals);
                  const lineTotal = line.quantity * unitMinor;
                  const extraShare =
                    totals.subtotal > 0
                      ? Math.round(((totals.shipping + totals.other) * lineTotal) / totals.subtotal)
                      : 0;
                  const estLandedUnit = line.quantity > 0 ? Math.round((lineTotal + extraShare) / line.quantity) : unitMinor;
                  return (
                    <tr key={idx}>
                      <td className="py-2.5 px-3">
                        <select
                          value={line.productId}
                          onChange={(e) => {
                            const prod = state.products.find((p) => p.id === e.target.value);
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      productId: e.target.value,
                                      unitCostStr: prod
                                        ? String(fromMinor(prod.purchasePriceMinor, activeCurrency.decimals))
                                        : l.unitCostStr,
                                    }
                                  : l
                              )
                            );
                          }}
                          className="w-full rounded border border-slate-200 px-2.5 py-1.5"
                        >
                          {state.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {isAr ? p.nameAr : p.nameEn}
                            </option>
                          ))}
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
                          className="w-24 rounded border border-slate-200 px-2 py-1.5 text-end font-mono-tabular"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-end">
                        <input
                          type="number"
                          step="0.01"
                          value={line.unitCostStr}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unitCostStr: e.target.value } : l))
                            )
                          }
                          className="w-28 rounded border border-slate-200 px-2 py-1.5 text-end font-mono-tabular"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-tabular font-semibold text-indigo-700">
                        {formatMoney(estLandedUnit, currencyCode, activeCurrency.decimals, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-end">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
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
            onClick={() =>
              setLines((prev) => [
                ...prev,
                {
                  productId: state.products[0]?.id || '',
                  quantity: 1,
                  useAltUnit: false,
                  unitCostStr: String(fromMinor(state.products[0]?.purchasePriceMinor || 0, 2)),
                },
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t(lang, 'إضافة صنف', 'Add Line')}</span>
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-3 border-t border-slate-200 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1">
                  <Truck className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{t(lang, 'تكلفة النقل والشحن', 'Freight & Shipping')}</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={shippingStr}
                  onChange={(e) => setShippingStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'مصاريف جمركية / أخرى', 'Other Landed Costs')}</label>
                <input
                  type="number"
                  step="0.01"
                  value={otherCostsStr}
                  onChange={(e) => setOtherCostsStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'ضريبة المدخلات', 'Input Tax')}</label>
                <input
                  type="number"
                  step="0.01"
                  value={taxStr}
                  onChange={(e) => setTaxStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'طريقة السداد', 'Payment Mode')}</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="Credit">{t(lang, 'آجل على حساب المورد', 'Credit')}</option>
                  <option value="Cash">{t(lang, 'نقداً / تحويل بنكي', 'Cash / Bank')}</option>
                  <option value="Mixed">{t(lang, 'مختلط (دفعة + آجل)', 'Mixed')}</option>
                </select>
              </div>
              {paymentMode !== 'Credit' && (
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">{t(lang, 'مصدر السداد', 'Cashbox / Bank')}</label>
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
              )}
              {paymentMode === 'Mixed' && (
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">{t(lang, 'الدفعة المسددة', 'Paid Amount')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={paidStr}
                    onChange={(e) => setPaidStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                  />
                </div>
              )}
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2">
              <div className="flex justify-between text-slate-600">
                <span>{t(lang, 'قيمة الأصناف:', 'Items Subtotal:')}</span>
                <span className="font-mono-tabular">
                  {formatMoney(totals.subtotal, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t(lang, 'الشحن والمصاريف الموزعة:', 'Allocated Freight & Costs:')}</span>
                <span className="font-mono-tabular">
                  {formatMoney(totals.shipping + totals.other, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t(lang, 'الضريبة:', 'Tax:')}</span>
                <span className="font-mono-tabular">
                  {formatMoney(totals.tax, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 border-t border-slate-200 pt-2">
                <span>{t(lang, 'إجمالي التكلفة الفعلية:', 'Total Landed Cost:')}</span>
                <span className="font-mono-tabular">
                  {formatMoney(totals.total, currencyCode, activeCurrency.decimals, lang)}
                </span>
              </div>
              <div className="pt-3 flex justify-end">
                <button
                  type="submit"
                  className="rounded-lg px-5 py-2 font-semibold text-white"
                  style={{ backgroundColor: state.branding.primaryColor }}
                >
                  {t(lang, 'ترحيل فاتورة المشتريات وتحديث التكلفة', 'Post Purchase & Update WAC')}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};

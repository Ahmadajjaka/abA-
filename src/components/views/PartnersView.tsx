import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Download, Plus, Receipt } from 'lucide-react';
import { postPartnerVoucher } from '../../core/accounting';
import { t } from '../../core/i18n';
import { formatMoney, toMinor } from '../../core/money';
import { exportCsv } from '../../core/storage';
import type { Customer, ErpState, Language, Supplier, User } from '../../core/types';

interface PartnersViewProps {
  state: ErpState;
  lang: Language;
  actor: User;
  onUpdateState: (next: ErpState) => void;
}

export const PartnersView: React.FC<PartnersViewProps> = ({ state, lang, actor, onUpdateState }) => {
  const isAr = lang === 'ar';
  const baseCur = state.company.baseCurrency;
  const [partnerTab, setPartnerTab] = useState<'Customer' | 'Supplier'>('Customer');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // Add partner form
  const [pName, setPName] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pTax, setPTax] = useState('');
  const [pOpening, setPOpening] = useState('0');

  // Voucher form
  const [voucherPartnerId, setVoucherPartnerId] = useState('');
  const [voucherCashboxId, setVoucherCashboxId] = useState(state.cashboxes[0]?.id || 'cb_main');
  const [voucherAmountStr, setVoucherAmountStr] = useState('');
  const [voucherNote, setVoucherNote] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const list = partnerTab === 'Customer' ? state.customers : state.suppliers;
  const selectedPartner = list.find((p) => p.id === selectedPartnerId) || null;
  const statementRows = state.partnerTransactions.filter(
    (tx) => tx.partnerType === partnerTab && tx.partnerId === selectedPartnerId
  );

  const handleAddPartner = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    const nowIso = new Date().toISOString();
    const openingMinor = toMinor(pOpening);
    const id = `${partnerTab === 'Customer' ? 'cust' : 'sup'}_${Date.now().toString(36)}`;

    if (partnerTab === 'Customer') {
      const c: Customer = {
        id,
        name: pName.trim(),
        phone: pPhone.trim(),
        address: pAddress.trim(),
        taxNumber: pTax.trim(),
        openingBalanceMinor: openingMinor,
        balanceMinor: openingMinor,
        isActive: true,
        createdAt: nowIso,
      };
      onUpdateState({
        ...state,
        customers: [c, ...state.customers],
        partnerTransactions:
          openingMinor !== 0
            ? [
                {
                  id: `ptx_${Date.now()}`,
                  partnerType: 'Customer',
                  partnerId: id,
                  voucherNumber: 'OPEN',
                  txType: 'OPENING',
                  amountMinor: openingMinor,
                  currencyCode: baseCur,
                  exchangeRate: '1.000000',
                  referenceId: id,
                  note: 'رصيد افتتاحي',
                  date: nowIso.slice(0, 10),
                },
                ...state.partnerTransactions,
              ]
            : state.partnerTransactions,
      });
    } else {
      const s: Supplier = {
        id,
        name: pName.trim(),
        phone: pPhone.trim(),
        address: pAddress.trim(),
        taxNumber: pTax.trim(),
        openingBalanceMinor: openingMinor,
        balanceMinor: openingMinor,
        isActive: true,
        createdAt: nowIso,
      };
      onUpdateState({
        ...state,
        suppliers: [s, ...state.suppliers],
        partnerTransactions:
          openingMinor !== 0
            ? [
                {
                  id: `ptx_${Date.now()}`,
                  partnerType: 'Supplier',
                  partnerId: id,
                  voucherNumber: 'OPEN',
                  txType: 'OPENING',
                  amountMinor: openingMinor,
                  currencyCode: baseCur,
                  exchangeRate: '1.000000',
                  referenceId: id,
                  note: 'رصيد افتتاحي',
                  date: nowIso.slice(0, 10),
                },
                ...state.partnerTransactions,
              ]
            : state.partnerTransactions,
      });
    }

    setPName('');
    setPPhone('');
    setPAddress('');
    setPTax('');
    setPOpening('0');
    setShowAddModal(false);
  };

  const handlePostVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const targetId = voucherPartnerId || list[0]?.id;
    if (!targetId) return;

    const res = postPartnerVoucher(
      state,
      {
        partnerType: partnerTab,
        partnerId: targetId,
        cashboxId: voucherCashboxId,
        amountMinor: toMinor(voucherAmountStr),
        date: new Date().toISOString().slice(0, 10),
        note: voucherNote,
      },
      actor
    );
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    onUpdateState(res.state);
    setVoucherAmountStr('');
    setVoucherNote('');
    setFeedback({
      ok: true,
      msg: t(
        lang,
        `تم ترحيل السند ${res.docNumber} وتحديث الرصيد والصندوق والقيد المحاسبي.`,
        `Voucher ${res.docNumber} posted successfully.`
      ),
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => {
              setPartnerTab('Customer');
              setSelectedPartnerId(null);
            }}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold ${
              partnerTab === 'Customer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t(lang, 'العملاء والذمم المدينة', 'Customers & Receivables')}
          </button>
          <button
            type="button"
            onClick={() => {
              setPartnerTab('Supplier');
              setSelectedPartnerId(null);
            }}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold ${
              partnerTab === 'Supplier' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t(lang, 'الموردون والذمم الدائنة', 'Suppliers & Payables')}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
          style={{ backgroundColor: state.branding.primaryColor }}
        >
          <Plus className="h-4 w-4" />
          <span>
            {partnerTab === 'Customer'
              ? t(lang, 'إضافة عميل جديد', 'Add Customer')
              : t(lang, 'إضافة مورد جديد', 'Add Supplier')}
          </span>
        </button>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Directory Table */}
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الاسم', 'Name')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الهاتف والعنوان', 'Contact')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الرصيد الافتتاحي', 'Opening')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الرصيد الحالي', 'Balance')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'كشف حساب', 'Statement')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((p) => (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50/70 ${selectedPartnerId === p.id ? 'bg-indigo-50/50' : ''}`}
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <div className="font-mono-tabular">{p.phone}</div>
                      <div className="text-[11px] text-slate-400">{p.address}</div>
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular text-slate-500">
                      {formatMoney(p.openingBalanceMinor, baseCur, 2, lang)}
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular font-bold text-slate-900">
                      {formatMoney(p.balanceMinor, baseCur, 2, lang)}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <button
                        type="button"
                        onClick={() => setSelectedPartnerId(p.id)}
                        className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{t(lang, 'كشف الحساب', 'Statement')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Receipt / Payment Voucher Form */}
        <form onSubmit={handlePostVoucher} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 h-fit">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Receipt className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {partnerTab === 'Customer'
                ? t(lang, 'إصدار سند قبض من عميل', 'Post Customer Receipt Voucher')
                : t(lang, 'إصدار سند دفع لمورد', 'Post Supplier Payment Voucher')}
            </h3>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                {partnerTab === 'Customer' ? t(lang, 'العميل', 'Customer') : t(lang, 'المورد', 'Supplier')}
              </label>
              <select
                value={voucherPartnerId || list[0]?.id || ''}
                onChange={(e) => setVoucherPartnerId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {list.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMoney(p.balanceMinor, baseCur, 2, lang)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'الصندوق / البنك', 'Cashbox / Bank')}</label>
              <select
                value={voucherCashboxId}
                onChange={(e) => setVoucherCashboxId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {state.cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    {isAr ? cb.nameAr : cb.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'المبلغ', 'Amount')}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={voucherAmountStr}
                onChange={(e) => setVoucherAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">{t(lang, 'البيان / المرجع', 'Memo')}</label>
              <input
                type="text"
                value={voucherNote}
                onChange={(e) => setVoucherNote(e.target.value)}
                placeholder={t(lang, 'سداد دفعة من الحساب', 'Account settlement')}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-semibold text-white"
            >
              {partnerTab === 'Customer'
                ? t(lang, 'اعتماد سند القبض', 'Post Receipt')
                : t(lang, 'اعتماد سند الدفع', 'Post Payment')}
            </button>
          </div>
        </form>
      </div>

      {/* Account Statement Panel */}
      {selectedPartner && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {t(lang, 'كشف حساب تفصيلي:', 'Account Statement:')} {selectedPartner.name}
              </h3>
              <p className="text-xs text-slate-500 font-mono-tabular">
                {t(lang, 'الرصيد الحالي:', 'Current Balance:')}{' '}
                {formatMoney(selectedPartner.balanceMinor, baseCur, 2, lang)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportCsv(
                  `statement_${selectedPartner.id}.csv`,
                  ['Date', 'Voucher', 'Type', 'Amount', 'Note'],
                  statementRows.map((r) => [r.date, r.voucherNumber, r.txType, r.amountMinor / 100, r.note])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t(lang, 'تصدير CSV/Excel', 'Export CSV')}</span>
            </button>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'رقم المستند', 'Voucher #')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'النوع', 'Type')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'البيان', 'Note')}</th>
                <th className="py-2.5 px-4 text-end font-semibold">{t(lang, 'الأثر على الرصيد', 'Impact')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {statementRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    {t(lang, 'لا توجد حركات مسجلة لهذا الحساب بعد.', 'No transactions recorded yet.')}
                  </td>
                </tr>
              ) : (
                statementRows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{r.date}</td>
                    <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-900">{r.voucherNumber}</td>
                    <td className="py-2.5 px-4 text-slate-700">{r.txType}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.note}</td>
                    <td
                      className={`py-2.5 px-4 text-end font-mono-tabular font-bold ${
                        r.amountMinor >= 0 ? 'text-slate-900' : 'text-emerald-700'
                      }`}
                    >
                      {formatMoney(r.amountMinor, r.currencyCode, 2, lang)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Add Partner Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddPartner}
            className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-6 shadow-xl space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
              {partnerTab === 'Customer'
                ? t(lang, 'إضافة عميل جديد', 'New Customer')
                : t(lang, 'إضافة مورد جديد', 'New Supplier')}
            </h3>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الاسم الكامل / المنشأة', 'Name')}</label>
                <input
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'رقم الهاتف', 'Phone')}</label>
                <input
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'العنوان', 'Address')}</label>
                <input
                  value={pAddress}
                  onChange={(e) => setPAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">{t(lang, 'الرقم الضريبي', 'VAT #')}</label>
                  <input
                    value={pTax}
                    onChange={(e) => setPTax(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">{t(lang, 'الرصيد الافتتاحي', 'Opening Balance')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={pOpening}
                    onChange={(e) => setPOpening(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-700"
              >
                {t(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white"
              >
                {t(lang, 'حفظ', 'Save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

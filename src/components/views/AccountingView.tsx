import React, { useState } from 'react';
import { CheckCircle2, Landmark, Scale, Wallet } from 'lucide-react';
import { computeProfitAndLoss, computeTrialBalance, postFinancialVoucher } from '../../core/accounting';
import { t } from '../../core/i18n';
import { formatMoney, toMinor } from '../../core/money';
import type { ErpState, Language, User } from '../../core/types';

interface AccountingViewProps {
  state: ErpState;
  lang: Language;
  actor: User;
  onUpdateState: (next: ErpState) => void;
}

export const AccountingView: React.FC<AccountingViewProps> = ({ state, lang, actor, onUpdateState }) => {
  const isAr = lang === 'ar';
  const baseCur = state.company.baseCurrency;
  const [tab, setTab] = useState<'cash' | 'journal' | 'trial' | 'pnl'>('cash');

  // Voucher state
  const [vType, setVType] = useState<'EXPENSE' | 'REVENUE' | 'DRAWING'>('EXPENSE');
  const [vCategory, setVCategory] = useState('إيجار ومرافق');
  const [vCashbox, setVCashbox] = useState(state.cashboxes[0]?.id || 'cb_main');
  const [vAmountStr, setVAmountStr] = useState('');
  const [vDesc, setVDesc] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const tb = computeTrialBalance(state);
  const pnl = computeProfitAndLoss(state);

  const handleSubmitVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = postFinancialVoucher(
      state,
      {
        voucherType: vType,
        category: vCategory,
        cashboxId: vCashbox,
        amountMinor: toMinor(vAmountStr),
        date: new Date().toISOString().slice(0, 10),
        description: vDesc,
      },
      actor
    );
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error });
      return;
    }
    onUpdateState(res.state);
    setVAmountStr('');
    setVDesc('');
    setFeedback({
      ok: true,
      msg: t(lang, 'تم تسجيل السند المالي وترحيل القيد المزدوج بنجاح.', 'Financial voucher and double-entry journal posted.'),
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 overflow-x-auto max-w-full">
          {[
            { id: 'cash', label: t(lang, 'الصناديق والمصروفات', 'Cashboxes & Vouchers'), icon: Wallet },
            { id: 'journal', label: t(lang, 'القيود اليومية', 'Journal Entries'), icon: Landmark },
            { id: 'trial', label: t(lang, 'ميزان المراجعة', 'Trial Balance'), icon: Scale },
            { id: 'pnl', label: t(lang, 'الأرباح والخسائر', 'Profit & Loss'), icon: Scale },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="text-xs font-semibold text-emerald-700">
          {tb.isBalanced
            ? t(lang, 'توازن القيود المزدوجة: متزن (المدين = الدائن)', 'Double-Entry Ledger: Balanced')
            : t(lang, 'تنبيه: عدم توازن في القيود', 'Ledger Imbalance')}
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

      {/* TAB 1: Cashboxes, Banks & Financial Vouchers */}
      {tab === 'cash' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {state.cashboxes.map((cb) => (
                <div key={cb.id} className="rounded-lg border border-slate-200 bg-white p-5 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500">
                    {cb.kind === 'Cash' ? t(lang, 'صندوق نقدي', 'Cash Register') : t(lang, 'حساب بنكي', 'Bank Account')}
                  </div>
                  <div className="text-sm font-bold text-slate-900">{isAr ? cb.nameAr : cb.nameEn}</div>
                  <div className="text-xl font-extrabold font-mono-tabular text-indigo-700 pt-1">
                    {formatMoney(cb.balanceMinor, cb.currencyCode, 2, lang)}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
                {t(lang, 'حركة النقدية والبنوك', 'Cash & Bank Transactions')}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                      <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'الحساب', 'Account')}</th>
                      <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'التصنيف', 'Category')}</th>
                      <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'البيان', 'Description')}</th>
                      <th className="py-2.5 px-4 text-end font-semibold">{t(lang, 'المبلغ', 'Amount')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.cashTransactions.map((ct) => {
                      const cb = state.cashboxes.find((c) => c.id === ct.cashboxId);
                      return (
                        <tr key={ct.id}>
                          <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{ct.transactionDate}</td>
                          <td className="py-2.5 px-4 text-slate-700">{cb ? (isAr ? cb.nameAr : cb.nameEn) : ct.cashboxId}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-700">{ct.category}</td>
                          <td className="py-2.5 px-4 text-slate-600">{ct.description}</td>
                          <td
                            className={`py-2.5 px-4 text-end font-mono-tabular font-bold ${
                              ct.transactionType === 'IN' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {ct.transactionType === 'IN' ? '+' : '-'}
                            {formatMoney(ct.amountMinor, ct.currencyCode, 2, lang)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Post Expense / Revenue / Personal Drawing */}
          <form onSubmit={handleSubmitVoucher} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 h-fit text-xs">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
              {t(lang, 'تسجيل مصروف / إيراد / مسحوبات', 'Record Expense / Revenue / Drawing')}
            </h3>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'نوع العملية', 'Entry Type')}</label>
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value as typeof vType)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="EXPENSE">{t(lang, 'مصروف تشغيلي (Expense)', 'Operating Expense')}</option>
                  <option value="REVENUE">{t(lang, 'إيرادات أخرى (Other Revenue)', 'Other Revenue')}</option>
                  <option value="DRAWING">{t(lang, 'مسحوبات شخصية (Owner Drawing)', 'Owner Drawing')}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'البند / الفئة', 'Category')}</label>
                <input
                  value={vCategory}
                  onChange={(e) => setVCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الصندوق / البنك', 'Cashbox / Bank')}</label>
                <select
                  value={vCashbox}
                  onChange={(e) => setVCashbox(e.target.value)}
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
                  value={vAmountStr}
                  onChange={(e) => setVAmountStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الوصف', 'Description')}</label>
                <input
                  value={vDesc}
                  onChange={(e) => setVDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-semibold text-white"
              >
                {t(lang, 'ترحيل السند المالي', 'Post Financial Entry')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: Double-Entry Journal Entries */}
      {tab === 'journal' && (
        <div className="space-y-4">
          {state.journalEntries.map((je) => (
            <div key={je.id} className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular font-bold text-indigo-700">{je.entryNumber}</span>
                  <span className="font-mono-tabular text-slate-500">{je.date}</span>
                  <span className="font-semibold text-slate-800">{je.description}</span>
                </div>
                <span className="text-slate-500">{je.createdBy}</span>
              </div>
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2 px-4 text-start font-semibold">{t(lang, 'رقم الحساب', 'Code')}</th>
                    <th className="py-2 px-4 text-start font-semibold">{t(lang, 'اسم الحساب', 'Account')}</th>
                    <th className="py-2 px-4 text-start font-semibold">{t(lang, 'البيان', 'Memo')}</th>
                    <th className="py-2 px-4 text-end font-semibold">{t(lang, 'مدين', 'Debit')}</th>
                    <th className="py-2 px-4 text-end font-semibold">{t(lang, 'دائن', 'Credit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {je.lines.map((line, i) => (
                    <tr key={i}>
                      <td className="py-2 px-4 font-mono-tabular text-slate-600">{line.accountCode}</td>
                      <td className="py-2 px-4 font-medium text-slate-900">{line.accountName}</td>
                      <td className="py-2 px-4 text-slate-500">{line.memo}</td>
                      <td className="py-2 px-4 text-end font-mono-tabular text-slate-900">
                        {line.debitMinor > 0 ? formatMoney(line.debitMinor, baseCur, 2, lang) : '—'}
                      </td>
                      <td className="py-2 px-4 text-end font-mono-tabular text-slate-900">
                        {line.creditMinor > 0 ? formatMoney(line.creditMinor, baseCur, 2, lang) : '—'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={3} className="py-2 px-4 text-end text-slate-700">
                      {t(lang, 'الإجمالي:', 'Total:')}
                    </td>
                    <td className="py-2 px-4 text-end font-mono-tabular text-slate-900">
                      {formatMoney(je.totalDebitMinor, baseCur, 2, lang)}
                    </td>
                    <td className="py-2 px-4 text-end font-mono-tabular text-slate-900">
                      {formatMoney(je.totalCreditMinor, baseCur, 2, lang)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: Trial Balance */}
      {tab === 'trial' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">{t(lang, 'ميزان المراجعة (دفتر الأستاذ العام)', 'General Ledger Trial Balance')}</h3>
            <span className="text-xs font-semibold text-emerald-700">
              {tb.isBalanced ? t(lang, 'متوازن 100%', '100% Balanced') : 'Imbalanced'}
            </span>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الكود', 'Code')}</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الحساب', 'Account')}</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'التصنيف', 'Type')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'إجمالي مدين', 'Total Debit')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'إجمالي دائن', 'Total Credit')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'صافي الرصيد', 'Net Balance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tb.rows.map((r) => (
                <tr key={r.accountCode} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-700">{r.accountCode}</td>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{isAr ? r.accountNameAr : r.accountNameEn}</td>
                  <td className="py-2.5 px-4 text-slate-500">{r.type}</td>
                  <td className="py-2.5 px-4 text-end font-mono-tabular text-slate-800 whitespace-nowrap">
                    {formatMoney(r.debitMinor, baseCur, 2, lang)}
                  </td>
                  <td className="py-2.5 px-4 text-end font-mono-tabular text-slate-800 whitespace-nowrap">
                    {formatMoney(r.creditMinor, baseCur, 2, lang)}
                  </td>
                  <td className="py-2.5 px-4 text-end font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                    {formatMoney(r.netBalanceMinor, baseCur, 2, lang)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td colSpan={3} className="py-3 px-4">
                  {t(lang, 'الإجمالي العام لميزان المراجعة', 'Trial Balance Grand Total')}
                </td>
                <td className="py-3 px-4 text-end font-mono-tabular whitespace-nowrap">
                  {formatMoney(tb.totalDebitMinor, baseCur, 2, lang)}
                </td>
                <td className="py-3 px-4 text-end font-mono-tabular whitespace-nowrap">
                  {formatMoney(tb.totalCreditMinor, baseCur, 2, lang)}
                </td>
                <td className="py-3 px-4 text-end font-mono-tabular whitespace-nowrap">
                  {formatMoney(tb.totalDebitMinor - tb.totalCreditMinor, baseCur, 2, lang)}
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* TAB 4: Profit & Loss Statement */}
      {tab === 'pnl' && (
        <div className="max-w-2xl rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              {t(lang, 'قائمة الدخل (الأرباح والخسائر)', 'Profit & Loss Statement')}
            </h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              { label: t(lang, 'إجمالي المبيعات', 'Gross Sales Revenue'), val: pnl.grossSalesMinor },
              { label: t(lang, '(-) مردودات المبيعات', '(-) Sales Returns'), val: -pnl.salesReturnsMinor },
              { label: t(lang, 'صافي المبيعات', 'Net Sales'), val: pnl.netSalesMinor, bold: true },
              { label: t(lang, '(-) تكلفة البضاعة المباعة (COGS)', '(-) Cost of Goods Sold'), val: -pnl.cogsMinor },
              { label: t(lang, 'مجمل الربح (Gross Profit)', 'Gross Profit'), val: pnl.grossProfitMinor, bold: true },
              { label: t(lang, '(+) إيرادات أخرى', '(+) Other Revenue'), val: pnl.otherRevenueMinor },
              { label: t(lang, '(-) المصروفات التشغيلية', '(-) Operating Expenses'), val: -pnl.operatingExpensesMinor },
              { label: t(lang, 'صافي الربح النهائي', 'Net Profit'), val: pnl.netProfitMinor, highlight: true },
            ].map((row, idx) => (
              <div
                key={idx}
                className={`px-6 py-3 flex items-center justify-between ${
                  row.highlight ? 'bg-indigo-50/70 font-extrabold text-sm text-indigo-900' : row.bold ? 'bg-slate-50 font-bold text-slate-900' : 'text-slate-700'
                }`}
              >
                <span>{row.label}</span>
                <span className="font-mono-tabular">{formatMoney(row.val, baseCur, 2, lang)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { AlertTriangle, ArrowUpRight, Banknote, Boxes, Receipt, TrendingUp } from 'lucide-react';
import { computeProfitAndLoss, getStockQty } from '../../core/accounting';
import { t } from '../../core/i18n';
import { formatMoney } from '../../core/money';
import type { ErpModuleKey, ErpState, Language } from '../../core/types';

interface DashboardViewProps {
  state: ErpState;
  lang: Language;
  onNavigate: (mod: ErpModuleKey) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ state, lang, onNavigate }) => {
  const isAr = lang === 'ar';
  const baseCur = state.company.baseCurrency;
  const pnl = computeProfitAndLoss(state);

  const totalCashMinor = state.cashboxes.reduce((s, c) => s + c.balanceMinor, 0);
  const totalInventoryMinor = state.products.reduce(
    (s, p) => s + getStockQty(state, p.id) * p.avgCostMinor,
    0
  );
  const totalReceivablesMinor = state.customers.reduce((s, c) => s + Math.max(0, c.balanceMinor), 0);
  const totalPayablesMinor = state.suppliers.reduce((s, sup) => s + Math.max(0, sup.balanceMinor), 0);

  const lowStockProducts = state.products.filter(
    (p) => getStockQty(state, p.id) <= p.reorderLevel
  );

  const recentInvoices = state.salesInvoices.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t(lang, 'صافي المبيعات', 'Net Sales')}</span>
            <TrendingUp className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular">
            {formatMoney(pnl.netSalesMinor, baseCur, 2, lang)}
          </div>
          <p className="text-xs text-slate-500">
            {t(lang, 'الربح الإجمالي:', 'Gross Profit:')}{' '}
            <span className="font-mono-tabular font-semibold text-emerald-700">
              {formatMoney(pnl.grossProfitMinor, baseCur, 2, lang)}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t(lang, 'صافي الربح التشغيلي', 'Net Operating Profit')}</span>
            <Receipt className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular">
            {formatMoney(pnl.netProfitMinor, baseCur, 2, lang)}
          </div>
          <p className="text-xs text-slate-500">
            {t(lang, 'المصروفات:', 'Operating Exp:')}{' '}
            <span className="font-mono-tabular font-semibold text-slate-700">
              {formatMoney(pnl.operatingExpensesMinor, baseCur, 2, lang)}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t(lang, 'السيولة النقدية والبنكية', 'Cash & Bank Balances')}</span>
            <Banknote className="h-4 w-4 text-cyan-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular">
            {formatMoney(totalCashMinor, baseCur, 2, lang)}
          </div>
          <p className="text-xs text-slate-500">
            {t(lang, 'ذمم العملاء:', 'Receivables:')}{' '}
            <span className="font-mono-tabular font-semibold text-slate-700">
              {formatMoney(totalReceivablesMinor, baseCur, 2, lang)}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t(lang, 'قيمة المخزون (متوسط التكلفة)', 'Inventory Valuation (WAC)')}</span>
            <Boxes className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular">
            {formatMoney(totalInventoryMinor, baseCur, 2, lang)}
          </div>
          <p className="text-xs text-slate-500">
            {t(lang, 'ذمم الموردين:', 'Payables:')}{' '}
            <span className="font-mono-tabular font-semibold text-slate-700">
              {formatMoney(totalPayablesMinor, baseCur, 2, lang)}
            </span>
          </p>
        </div>
      </div>

      {/* Main Two-Column Analytical Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Sales Table */}
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">
              {t(lang, 'أحدث الفواتير وعروض الأسعار', 'Recent Sales & Quotations')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              <span>{t(lang, 'فتح وحدة المبيعات', 'Open Sales')}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'رقم المستند', 'Document #')}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'العميل', 'Customer')}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'الحالة', 'Status')}</th>
                  <th className="py-2.5 px-4 text-end font-semibold">{t(lang, 'الإجمالي', 'Total')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-900">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{inv.customerName}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{inv.invoiceDate}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-semibold ${
                          inv.status === 'Posted'
                            ? 'text-emerald-700'
                            : inv.status === 'Returned'
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {inv.status === 'Posted'
                          ? t(lang, 'معتمدة', 'Posted')
                          : inv.status === 'Returned'
                          ? t(lang, 'مرتجعة', 'Returned')
                          : t(lang, 'عرض سعر', 'Quotation')}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular font-semibold text-slate-900">
                      {formatMoney(inv.totalMinor, inv.currencyCode, 2, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Stock Reorder Alerts & Cashboxes */}
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  {t(lang, 'تنبيهات الحد الأدنى للمخزون', 'Low Stock Reorder Alerts')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                {t(lang, 'المخزون', 'Inventory')}
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {lowStockProducts.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">
                  {t(lang, 'جميع الأصناف فوق الحد الأدنى للطلب.', 'All products are above reorder levels.')}
                </p>
              ) : (
                lowStockProducts.map((p) => {
                  const qty = getStockQty(state, p.id);
                  return (
                    <div key={p.id} className="px-5 py-3 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {isAr ? p.nameAr : p.nameEn}
                        </p>
                        <p className="text-slate-500 font-mono-tabular">
                          {p.sku} · {t(lang, 'الحد:', 'Min:')} {p.reorderLevel}
                        </p>
                      </div>
                      <span className="font-mono-tabular font-bold text-red-600 shrink-0 ms-3">
                        {qty} {p.baseUnit}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">
                {t(lang, 'أرصدة الصناديق والبنوك', 'Cashboxes & Bank Accounts')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('accounting')}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                {t(lang, 'المالية', 'Finance')}
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {state.cashboxes.map((cb) => (
                <div key={cb.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{isAr ? cb.nameAr : cb.nameEn}</p>
                    <p className="text-slate-500">{cb.kind === 'Cash' ? t(lang, 'صندوق نقدي', 'Cash') : t(lang, 'حساب بنكي', 'Bank')}</p>
                  </div>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {formatMoney(cb.balanceMinor, cb.currencyCode, 2, lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

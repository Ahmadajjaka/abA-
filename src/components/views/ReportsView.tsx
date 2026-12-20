import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { computeProfitAndLoss, getStockQty } from '../../core/accounting';
import { t } from '../../core/i18n';
import { formatMoney } from '../../core/money';
import { exportCsv } from '../../core/storage';
import type { ErpState, Language } from '../../core/types';

interface ReportsViewProps {
  state: ErpState;
  lang: Language;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ state, lang }) => {
  const isAr = lang === 'ar';
  const baseCur = state.company.baseCurrency;
  const [reportType, setReportType] = useState<'sales' | 'inventory' | 'debts' | 'profit'>('sales');
  const pnl = computeProfitAndLoss(state);

  const postedSales = state.salesInvoices.filter((i) => i.status === 'Posted');

  const handleExport = () => {
    if (reportType === 'sales') {
      exportCsv(
        'axion_sales_report.csv',
        ['Invoice', 'Date', 'Customer', 'Status', 'Total', 'COGS', 'Gross Profit'],
        postedSales.map((s) => [
          s.invoiceNumber,
          s.invoiceDate,
          s.customerName,
          s.status,
          s.totalMinor / 100,
          s.cogsMinor / 100,
          (s.subtotalMinor - s.discountMinor - s.cogsMinor) / 100,
        ])
      );
    } else if (reportType === 'inventory') {
      exportCsv(
        'axion_inventory_valuation.csv',
        ['SKU', 'Product', 'Qty', 'AvgCost', 'SalePrice', 'TotalValuation'],
        state.products.map((p) => {
          const qty = getStockQty(state, p.id);
          return [
            p.sku,
            isAr ? p.nameAr : p.nameEn,
            qty,
            p.avgCostMinor / 100,
            p.salePriceMinor / 100,
            (qty * p.avgCostMinor) / 100,
          ];
        })
      );
    } else if (reportType === 'debts') {
      exportCsv(
        'axion_debts_report.csv',
        ['Type', 'Partner', 'Phone', 'Balance'],
        [
          ...state.customers.map((c) => ['Customer (Receivable)', c.name, c.phone, c.balanceMinor / 100]),
          ...state.suppliers.map((s) => ['Supplier (Payable)', s.name, s.phone, s.balanceMinor / 100]),
        ]
      );
    } else {
      exportCsv(
        'axion_profit_loss.csv',
        ['Metric', 'Amount'],
        [
          ['Gross Sales', pnl.grossSalesMinor / 100],
          ['Sales Returns', pnl.salesReturnsMinor / 100],
          ['Net Sales', pnl.netSalesMinor / 100],
          ['COGS', pnl.cogsMinor / 100],
          ['Gross Profit', pnl.grossProfitMinor / 100],
          ['Operating Expenses', pnl.operatingExpensesMinor / 100],
          ['Net Profit', pnl.netProfitMinor / 100],
        ]
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 overflow-x-auto max-w-full">
          {[
            { id: 'sales', label: t(lang, 'تقرير المبيعات والربحية', 'Sales & Margin') },
            { id: 'inventory', label: t(lang, 'تقييم المخزون والركود', 'Inventory Valuation') },
            { id: 'debts', label: t(lang, 'الذمم والديون', 'Receivables & Payables') },
            { id: 'profit', label: t(lang, 'ملخص الأرباح والخسائر', 'P&L Summary') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id as typeof reportType)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                reportType === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t(lang, 'تصدير Excel / CSV', 'Export Excel (CSV)')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: state.branding.primaryColor }}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t(lang, 'طباعة / تصدير PDF', 'Print / PDF')}</span>
          </button>
        </div>
      </div>

      {reportType === 'sales' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الفاتورة', 'Invoice')}</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'العميل', 'Customer')}</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'صافي البيع', 'Net Sale')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'التكلفة (COGS)', 'COGS')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الربح النقدي', 'Gross Margin')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {postedSales.map((inv) => {
                const netSale = inv.subtotalMinor - inv.discountMinor;
                const margin = netSale - inv.cogsMinor;
                return (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-4 font-mono-tabular font-bold">{inv.invoiceNumber}</td>
                    <td className="py-2.5 px-4">{inv.customerName}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{inv.invoiceDate}</td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular">
                      {formatMoney(netSale, inv.currencyCode, 2, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular text-slate-600">
                      {formatMoney(inv.cogsMinor, baseCur, 2, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular font-bold text-emerald-700">
                      {formatMoney(margin, baseCur, 2, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {reportType === 'inventory' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 text-start font-semibold">SKU</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'المنتج', 'Product')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الكمية', 'Qty')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'متوسط التكلفة', 'Avg Cost')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'إجمالي التقييم', 'Valuation')}</th>
                <th className="py-3 px-4 text-end font-semibold">{t(lang, 'القيمة البيعية المتوقعة', 'Retail Value')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.products.map((p) => {
                const qty = getStockQty(state, p.id);
                return (
                  <tr key={p.id}>
                    <td className="py-2.5 px-4 font-mono-tabular">{p.sku}</td>
                    <td className="py-2.5 px-4 font-semibold">{isAr ? p.nameAr : p.nameEn}</td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular">{qty}</td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular">
                      {formatMoney(p.avgCostMinor, baseCur, 2, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular font-bold">
                      {formatMoney(qty * p.avgCostMinor, baseCur, 2, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono-tabular text-indigo-700 font-semibold">
                      {formatMoney(qty * p.salePriceMinor, baseCur, 2, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {reportType === 'debts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold">
              {t(lang, 'ديون العملاء (الذمم المدينة)', 'Customer Receivables')}
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {state.customers.map((c) => (
                <div key={c.id} className="px-4 py-2.5 flex justify-between">
                  <span className="font-semibold text-slate-800">{c.name}</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {formatMoney(c.balanceMinor, baseCur, 2, lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold">
              {t(lang, 'مستحقات الموردين (الذمم الدائنة)', 'Supplier Payables')}
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {state.suppliers.map((s) => (
                <div key={s.id} className="px-4 py-2.5 flex justify-between">
                  <span className="font-semibold text-slate-800">{s.name}</span>
                  <span className="font-mono-tabular font-bold text-amber-700">
                    {formatMoney(s.balanceMinor, baseCur, 2, lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {reportType === 'profit' && (
        <div className="max-w-xl rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
          {[
            { l: t(lang, 'صافي المبيعات', 'Net Sales'), v: pnl.netSalesMinor },
            { l: t(lang, 'تكلفة البضاعة المباعة', 'COGS'), v: -pnl.cogsMinor },
            { l: t(lang, 'مجمل الربح', 'Gross Profit'), v: pnl.grossProfitMinor, bold: true },
            { l: t(lang, 'إيرادات أخرى', 'Other Revenue'), v: pnl.otherRevenueMinor },
            { l: t(lang, 'المصروفات التشغيلية', 'Operating Expenses'), v: -pnl.operatingExpensesMinor },
            { l: t(lang, 'صافي الربح النهائي', 'Net Profit'), v: pnl.netProfitMinor, bold: true },
          ].map((r, i) => (
            <div key={i} className={`px-5 py-3 flex justify-between ${r.bold ? 'bg-slate-50 font-bold text-slate-900' : ''}`}>
              <span>{r.l}</span>
              <span className="font-mono-tabular">{formatMoney(r.v, baseCur, 2, lang)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

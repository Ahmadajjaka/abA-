import type { ErpModuleKey, Language } from './types';

export const MODULE_LABELS: Record<ErpModuleKey, { ar: string; en: string }> = {
  dashboard: { ar: 'لوحة التحكم', en: 'Dashboard' },
  products: { ar: 'المنتجات والأسعار', en: 'Products & Pricing' },
  inventory: { ar: 'المستودعات والمخزون', en: 'Warehouses & Stock' },
  sales: { ar: 'المبيعات والفواتير', en: 'Sales & Quotes' },
  purchases: { ar: 'المشتريات والتوريد', en: 'Purchases & Costing' },
  partners: { ar: 'العملاء والموردون', en: 'Customers & Suppliers' },
  accounting: { ar: 'الإدارة المالية والمحاسبة', en: 'Financials & Ledger' },
  reports: { ar: 'التقارير والتصدير', en: 'Reports & Export' },
  settings: { ar: 'الإعدادات والترخيص', en: 'Settings & License' },
};

export function t(lang: Language, ar: string, en: string): string {
  return lang === 'ar' ? ar : en;
}

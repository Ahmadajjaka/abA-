import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowLeftRight, Barcode, Boxes, ClipboardCheck, Plus, Search } from 'lucide-react';
import { getStockQty, postStockAdjustment } from '../../core/accounting';
import { t } from '../../core/i18n';
import { formatMoney, fromMinor, toMinor } from '../../core/money';
import type { ErpState, Language, Product, User } from '../../core/types';

interface ProductsInventoryViewProps {
  state: ErpState;
  lang: Language;
  actor: User;
  initialTab?: 'catalog' | 'warehouses' | 'movements' | 'adjust';
  onUpdateState: (next: ErpState) => void;
}

export const ProductsInventoryView: React.FC<ProductsInventoryViewProps> = ({
  state,
  lang,
  actor,
  initialTab = 'catalog',
  onUpdateState,
}) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'catalog' | 'warehouses' | 'movements' | 'adjust'>(initialTab);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [showLowOnly, setShowLowOnly] = useState(false);

  // Add / Edit Product modal
  const [showProductModal, setShowProductModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formSku, setFormSku] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formNameAr, setFormNameAr] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formCatId, setFormCatId] = useState(state.categories[0]?.id || 'cat_elec');
  const [formBaseUnit, setFormBaseUnit] = useState('حبة');
  const [formAltUnit, setFormAltUnit] = useState('كرتون');
  const [formAltScale, setFormAltScale] = useState('1');
  const [formPurchasePrice, setFormPurchasePrice] = useState('0');
  const [formSalePrice, setFormSalePrice] = useState('0');
  const [formWholesalePrice, setFormWholesalePrice] = useState('0');
  const [formReorderLevel, setFormReorderLevel] = useState('5');

  // Stock adjustment form
  const [adjWarehouseId, setAdjWarehouseId] = useState(state.warehouses[0]?.id || 'wh_main');
  const [adjProductId, setAdjProductId] = useState(state.products[0]?.id || '');
  const [adjQty, setAdjQty] = useState('0');
  const [adjNote, setAdjNote] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.categoryId !== categoryFilter) return false;
      const qty =
        warehouseFilter === 'ALL'
          ? getStockQty(state, p.id)
          : getStockQty(state, p.id, warehouseFilter);
      if (showLowOnly && qty > p.reorderLevel) return false;
      if (!q) return true;
      return (
        p.nameAr.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [state, search, categoryFilter, warehouseFilter, showLowOnly]);

  const openNewProduct = () => {
    setEditId(null);
    setFormSku(`AX-PRD-${Math.floor(100 + Math.random() * 899)}`);
    setFormBarcode(`628100${Math.floor(1000000 + Math.random() * 8999999)}`);
    setFormNameAr('');
    setFormNameEn('');
    setFormCatId(state.categories[0]?.id || 'cat_elec');
    setFormBaseUnit('حبة');
    setFormAltUnit('كرتون');
    setFormAltScale('1');
    setFormPurchasePrice('100.00');
    setFormSalePrice('150.00');
    setFormWholesalePrice('135.00');
    setFormReorderLevel('5');
    setShowProductModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditId(p.id);
    setFormSku(p.sku);
    setFormBarcode(p.barcode);
    setFormNameAr(p.nameAr);
    setFormNameEn(p.nameEn);
    setFormCatId(p.categoryId);
    setFormBaseUnit(p.baseUnit);
    setFormAltUnit(p.altUnit);
    setFormAltScale(String(p.altUnitScale));
    setFormPurchasePrice(String(fromMinor(p.purchasePriceMinor, 2)));
    setFormSalePrice(String(fromMinor(p.salePriceMinor, 2)));
    setFormWholesalePrice(String(fromMinor(p.wholesalePriceMinor, 2)));
    setFormReorderLevel(String(p.reorderLevel));
    setShowProductModal(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNameAr.trim() || !formSku.trim()) return;
    const nowIso = new Date().toISOString();
    const pMinor = toMinor(formPurchasePrice);
    const sMinor = toMinor(formSalePrice);
    const wMinor = toMinor(formWholesalePrice);
    const scale = Math.max(1, parseInt(formAltScale, 10) || 1);
    const reorder = Math.max(0, parseInt(formReorderLevel, 10) || 0);

    if (editId) {
      const updated = state.products.map((p) =>
        p.id === editId
          ? {
              ...p,
              sku: formSku.trim(),
              barcode: formBarcode.trim(),
              nameAr: formNameAr.trim(),
              nameEn: formNameEn.trim() || formNameAr.trim(),
              categoryId: formCatId,
              baseUnit: formBaseUnit.trim() || 'حبة',
              altUnit: formAltUnit.trim() || formBaseUnit.trim(),
              altUnitScale: scale,
              purchasePriceMinor: pMinor,
              salePriceMinor: sMinor,
              wholesalePriceMinor: wMinor,
              reorderLevel: reorder,
              updatedAt: nowIso,
            }
          : p
      );
      onUpdateState({
        ...state,
        products: updated,
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            userId: actor.id,
            userName: actor.fullName,
            action: 'UPDATE_PRODUCT',
            entityType: 'Product',
            entityId: editId,
            summary: `تحديث بيانات المنتج ${formNameAr}`,
            createdAt: nowIso,
          },
          ...state.auditLogs,
        ],
      });
    } else {
      const newId = `prod_${Date.now().toString(36)}`;
      const newProd: Product = {
        id: newId,
        sku: formSku.trim(),
        barcode: formBarcode.trim(),
        nameAr: formNameAr.trim(),
        nameEn: formNameEn.trim() || formNameAr.trim(),
        categoryId: formCatId,
        baseUnit: formBaseUnit.trim() || 'حبة',
        altUnit: formAltUnit.trim() || formBaseUnit.trim(),
        altUnitScale: scale,
        purchasePriceMinor: pMinor,
        avgCostMinor: pMinor,
        salePriceMinor: sMinor,
        wholesalePriceMinor: wMinor,
        currencyCode: state.company.baseCurrency,
        reorderLevel: reorder,
        isActive: true,
        lastMovedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      onUpdateState({
        ...state,
        products: [newProd, ...state.products],
        stockBalances: [
          ...state.stockBalances,
          { productId: newId, warehouseId: state.warehouses[0]?.id || 'wh_main', quantityScaled: 0 },
        ],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            userId: actor.id,
            userName: actor.fullName,
            action: 'CREATE_PRODUCT',
            entityType: 'Product',
            entityId: newId,
            summary: `إضافة منتج جديد ${newProd.nameAr} (${newProd.sku})`,
            createdAt: nowIso,
          },
          ...state.auditLogs,
        ],
      });
    }
    setShowProductModal(false);
  };

  const handleApplyAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const qty = parseInt(adjQty, 10);
    if (Number.isNaN(qty) || qty < 0) {
      setFeedback({ ok: false, msg: t(lang, 'يرجى إدخال كمية جرد صحيحة', 'Enter a valid quantity') });
      return;
    }
    const res = postStockAdjustment(
      state,
      {
        productId: adjProductId,
        warehouseId: adjWarehouseId,
        newQuantityScaled: qty,
        note: adjNote,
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
      msg: t(lang, 'تم اعتماد تسوية الجرد وترحيل قيد الفروقات بنجاح.', 'Stock adjustment posted with accounting entry.'),
    });
    setAdjNote('');
  };

  const isStale = (iso: string) => {
    const days = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
    return days > 90;
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[
            { id: 'catalog', label: t(lang, 'دليل المنتجات والأسعار', 'Products & Pricing'), icon: Barcode },
            { id: 'warehouses', label: t(lang, 'أرصدة المستودعات', 'Warehouse Balances'), icon: Boxes },
            { id: 'movements', label: t(lang, 'حركات المخزون', 'Stock Movements'), icon: ArrowLeftRight },
            { id: 'adjust', label: t(lang, 'الجرد والتسويات', 'Stock Count & Adjust'), icon: ClipboardCheck },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={openNewProduct}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors"
          style={{ backgroundColor: state.branding.primaryColor }}
        >
          <Plus className="h-4 w-4" />
          <span>{t(lang, 'إضافة منتج جديد', 'Add Product')}</span>
        </button>
      </div>

      {/* Filters Bar */}
      {(tab === 'catalog' || tab === 'warehouses') && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className={`h-4 w-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
                isAr ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'بحث بالاسم أو SKU أو الباركود...', 'Search by name, SKU, or barcode...')}
              className={`w-full rounded-lg border border-slate-200 py-2 text-xs focus:border-indigo-600 focus:outline-none ${
                isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t(lang, 'تصفية حسب التصنيف', 'Filter by category')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="ALL">{t(lang, 'كل التصنيفات', 'All Categories')}</option>
            {state.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {isAr ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>

          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            aria-label={t(lang, 'تصفية حسب المستودع', 'Filter by warehouse')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="ALL">{t(lang, 'كل المستودعات', 'All Warehouses')}</option>
            {state.warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {isAr ? w.nameAr : w.nameEn}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={showLowOnly}
              onChange={(e) => setShowLowOnly(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>{t(lang, 'الحد الأدنى فقط', 'Low Stock Only')}</span>
          </label>
        </div>
      )}

      {/* TAB 1: Catalog & Pricing */}
      {tab === 'catalog' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">SKU / {t(lang, 'الباركود', 'Barcode')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'المنتج', 'Product')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الوحدة / التحويل', 'Unit')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'متوسط التكلفة', 'Avg Cost')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'سعر الجملة', 'Wholesale')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'سعر المفرق', 'Retail')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الرصيد المتاح', 'In Stock')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const qty =
                    warehouseFilter === 'ALL'
                      ? getStockQty(state, p.id)
                      : getStockQty(state, p.id, warehouseFilter);
                  const low = qty <= p.reorderLevel;
                  const stale = isStale(p.lastMovedAt);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-tabular">
                        <div className="font-semibold text-slate-900">{p.sku}</div>
                        <div className="text-[11px] text-slate-400">{p.barcode}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{isAr ? p.nameAr : p.nameEn}</div>
                        {stale && (
                          <span className="text-[11px] font-medium text-amber-700">
                            {t(lang, 'بضاعة راكدة (> 90 يوم)', 'Slow-moving (> 90d)')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {p.baseUnit}
                        {p.altUnitScale > 1 ? ` · ${p.altUnit} (${p.altUnitScale})` : ''}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular text-slate-700">
                        {formatMoney(p.avgCostMinor, p.currencyCode, 2, lang)}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular text-slate-700">
                        {formatMoney(p.wholesalePriceMinor, p.currencyCode, 2, lang)}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular font-semibold text-slate-900">
                        {formatMoney(p.salePriceMinor, p.currencyCode, 2, lang)}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular">
                        <span className={`font-bold ${low ? 'text-red-600' : 'text-emerald-700'}`}>
                          {qty} {p.baseUnit}
                        </span>
                        {low && (
                          <div className="text-[10px] text-red-600">
                            {t(lang, `تحت الحد (${p.reorderLevel})`, `Low (min ${p.reorderLevel})`)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-end">
                        <button
                          type="button"
                          onClick={() => openEditProduct(p)}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          {t(lang, 'تعديل', 'Edit')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Warehouse Balances Matrix */}
      {tab === 'warehouses' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'المنتج', 'Product')}</th>
                  {state.warehouses.map((w) => (
                    <th key={w.id} className="py-3 px-4 text-end font-semibold">
                      {isAr ? w.nameAr : w.nameEn}
                    </th>
                  ))}
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الإجمالي', 'Total')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'القيمة بالتكلفة', 'Valuation')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const total = getStockQty(state, p.id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900">{isAr ? p.nameAr : p.nameEn}</span>
                        <span className="ms-2 font-mono-tabular text-slate-400">{p.sku}</span>
                      </td>
                      {state.warehouses.map((w) => (
                        <td key={w.id} className="py-3 px-4 text-end font-mono-tabular text-slate-700">
                          {getStockQty(state, p.id, w.id)} {p.baseUnit}
                        </td>
                      ))}
                      <td className="py-3 px-4 text-end font-mono-tabular font-bold text-slate-900">
                        {total} {p.baseUnit}
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular font-semibold text-slate-800">
                        {formatMoney(total * p.avgCostMinor, state.company.baseCurrency, 2, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Stock Movements */}
      {tab === 'movements' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'التاريخ', 'Date')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'الصنف', 'Product')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'المستودع', 'Warehouse')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'النوع', 'Type')}</th>
                  <th className="py-3 px-4 text-end font-semibold">{t(lang, 'الكمية', 'Qty')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'المرجع / البيان', 'Reference')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.stockMovements.map((m) => {
                  const prod = state.products.find((p) => p.id === m.productId);
                  const wh = state.warehouses.find((w) => w.id === m.warehouseId);
                  const isIn = m.movementType === 'IN' || m.movementType === 'ADJUST_IN';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-500">
                        {m.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {prod ? (isAr ? prod.nameAr : prod.nameEn) : m.productId}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {wh ? (isAr ? wh.nameAr : wh.nameEn) : m.warehouseId}
                      </td>
                      <td className="py-2.5 px-4 font-semibold">
                        <span className={isIn ? 'text-emerald-700' : 'text-red-600'}>
                          {m.movementType}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-end font-mono-tabular font-bold">
                        {isIn ? '+' : '-'}
                        {m.quantityScaled}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{m.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Stock Count & Adjustment */}
      {tab === 'adjust' && (
        <div className="max-w-xl rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              {t(lang, 'الجرد الفعلي وتسوية المخزون', 'Physical Stock Count & Adjustment')}
            </h3>
            <p className="text-xs text-slate-500">
              {t(
                lang,
                'يتم تسجيل تسوية الكميات عبر حركة مخزنية معتمدة وقيد محاسبي آلي لفروقات الجرد.',
                'Adjustments automatically post a stock movement and balanced inventory variance journal entry.'
              )}
            </p>
          </div>

          <form onSubmit={handleApplyAdjustment} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {t(lang, 'المستودع', 'Warehouse')}
                </label>
                <select
                  value={adjWarehouseId}
                  onChange={(e) => setAdjWarehouseId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {state.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {isAr ? w.nameAr : w.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {t(lang, 'المنتج', 'Product')}
                </label>
                <select
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {isAr ? p.nameAr : p.nameEn} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
              <span className="text-slate-600">{t(lang, 'الرصيد الدفتري الحالي:', 'Current Book Quantity:')}</span>
              <span className="font-mono-tabular font-bold text-slate-900">
                {getStockQty(state, adjProductId, adjWarehouseId)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {t(lang, 'الكمية الفعلية بعد الجرد', 'New Physical Count')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-tabular"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {t(lang, 'سبب التسوية', 'Adjustment Note')}
                </label>
                <input
                  type="text"
                  value={adjNote}
                  onChange={(e) => setAdjNote(e.target.value)}
                  placeholder={t(lang, 'مثال: جرد نهاية الشهر', 'e.g., Monthly audit')}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs flex items-center gap-2 ${
                  feedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{feedback.msg}</span>
              </div>
            )}

            <button
              type="submit"
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
            >
              {t(lang, 'اعتماد التسوية الجردية', 'Post Stock Adjustment')}
            </button>
          </form>
        </div>
      )}

      {/* Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-xl rounded-xl bg-white border border-slate-200 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editId ? t(lang, 'تعديل بيانات المنتج', 'Edit Product') : t(lang, 'إضافة منتج جديد', 'New Product')}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                {t(lang, 'إغلاق', 'Close')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">SKU</label>
                <input
                  value={formSku}
                  onChange={(e) => setFormSku(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الباركود', 'Barcode')}</label>
                <input
                  value={formBarcode}
                  onChange={(e) => setFormBarcode(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الاسم (عربي)', 'Name (AR)')}</label>
                <input
                  value={formNameAr}
                  onChange={(e) => setFormNameAr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الاسم (إنجليزي)', 'Name (EN)')}</label>
                <input
                  value={formNameEn}
                  onChange={(e) => setFormNameEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'التصنيف', 'Category')}</label>
                <select
                  value={formCatId}
                  onChange={(e) => setFormCatId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  {state.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isAr ? c.nameAr : c.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'حد إعادة الطلب', 'Reorder Level')}</label>
                <input
                  type="number"
                  min={0}
                  value={formReorderLevel}
                  onChange={(e) => setFormReorderLevel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الوحدة الأساسية', 'Base Unit')}</label>
                <input
                  value={formBaseUnit}
                  onChange={(e) => setFormBaseUnit(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'الوحدة الكبرى + المعامل', 'Alt Unit & Scale')}</label>
                <div className="flex gap-2">
                  <input
                    value={formAltUnit}
                    onChange={(e) => setFormAltUnit(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2"
                  />
                  <input
                    type="number"
                    min={1}
                    value={formAltScale}
                    onChange={(e) => setFormAltScale(e.target.value)}
                    className="w-20 rounded-lg border border-slate-200 px-2 py-2 font-mono-tabular"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'سعر الشراء', 'Purchase Price')}</label>
                <input
                  type="number"
                  step="0.01"
                  value={formPurchasePrice}
                  onChange={(e) => setFormPurchasePrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">{t(lang, 'سعر المفرق (البيع)', 'Retail Sale Price')}</label>
                <input
                  type="number"
                  step="0.01"
                  value={formSalePrice}
                  onChange={(e) => setFormSalePrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="font-semibold text-slate-700">{t(lang, 'سعر الجملة', 'Wholesale Price')}</label>
                <input
                  type="number"
                  step="0.01"
                  value={formWholesalePrice}
                  onChange={(e) => setFormWholesalePrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                {t(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
              >
                {t(lang, 'حفظ المنتج', 'Save Product')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

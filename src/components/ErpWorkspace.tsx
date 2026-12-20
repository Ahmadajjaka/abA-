import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { MODULE_LABELS, t } from '../core/i18n';
import { isModuleEnabled } from '../core/licensing';
import type { ErpModuleKey, ErpState, Language, User } from '../core/types';
import { AccountingView } from './views/AccountingView';
import { DashboardView } from './views/DashboardView';
import { PartnersView } from './views/PartnersView';
import { ProductsInventoryView } from './views/ProductsInventoryView';
import { PurchasesView } from './views/PurchasesView';
import { ReportsView } from './views/ReportsView';
import { SalesView } from './views/SalesView';
import { SettingsLicenseView } from './views/SettingsLicenseView';

interface ErpWorkspaceProps {
  state: ErpState;
  lang: Language;
  currentUser: User;
  onChangeLang: (lang: Language) => void;
  onUpdateState: (next: ErpState) => void;
  onLogout: () => void;
}

const NAV_ITEMS: { key: ErpModuleKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', icon: LayoutDashboard },
  { key: 'products', icon: Package },
  { key: 'inventory', icon: Boxes },
  { key: 'sales', icon: ShoppingCart },
  { key: 'purchases', icon: Truck },
  { key: 'partners', icon: Users },
  { key: 'accounting', icon: BarChart3 },
  { key: 'reports', icon: FileSpreadsheet },
  { key: 'settings', icon: Settings },
];

export const ErpWorkspace: React.FC<ErpWorkspaceProps> = ({
  state,
  lang,
  currentUser,
  onChangeLang,
  onUpdateState,
  onLogout,
}) => {
  const isAr = lang === 'ar';
  const [activeModule, setActiveModule] = useState<ErpModuleKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const userRole = state.roles.find((r) => r.roleId === currentUser.roleId);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [lang, isAr]);

  const canAccessModule = (key: ErpModuleKey): boolean => {
    const licenseOk = isModuleEnabled(state.license, key);
    const roleOk = userRole ? userRole.modules.includes(key) : true;
    return licenseOk && roleOk;
  };

  const handleSelectModule = (key: ErpModuleKey) => {
    if (!canAccessModule(key)) return;
    setActiveModule(key);
    setMobileMenuOpen(false);
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-slate-900 text-slate-100">
      <div>
        {/* Brand Block */}
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800">
          <div
            className="h-8 w-8 rounded-lg flex items-center justify-center text-sm font-extrabold text-white shrink-0"
            style={{ backgroundColor: state.branding.primaryColor }}
          >
            {state.branding.displayName.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">
              {state.branding.displayName}
            </div>
            <div className="text-[11px] text-slate-400 truncate">{state.company.companyName}</div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary ERP Modules" className="p-3 space-y-1">
          {NAV_ITEMS.map(({ key, icon: Icon }) => {
            const allowed = canAccessModule(key);
            const active = activeModule === key;
            const label = isAr ? MODULE_LABELS[key].ar : MODULE_LABELS[key].en;
            return (
              <button
                key={key}
                type="button"
                disabled={!allowed}
                onClick={() => handleSelectModule(key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white'
                    : allowed
                    ? 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    : 'text-slate-600 cursor-not-allowed opacity-50'
                }`}
                style={active ? { backgroundColor: state.branding.primaryColor } : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* User & License Footer */}
      <div className="border-t border-slate-800 p-4 space-y-3 text-xs">
        <div className="space-y-0.5">
          <div className="font-semibold text-white truncate">{currentUser.fullName}</div>
          <div className="text-[11px] text-slate-400">
            {userRole ? (isAr ? userRole.nameAr : userRole.nameEn) : ''} ·{' '}
            {state.license?.payload.edition || 'Unlicensed'}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{t(lang, 'تسجيل الخروج', 'Sign Out')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-testid="erp-workspace"
      className="min-h-screen flex bg-slate-50 text-slate-900"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block w-[260px] shrink-0 border-e border-slate-200">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] h-full shadow-2xl">
            <SidebarContent />
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-950/60"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header Bar */}
        <header className="no-print h-16 shrink-0 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-700"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400 truncate">
                {state.company.companyName} /{' '}
                {isAr ? MODULE_LABELS[activeModule].ar : MODULE_LABELS[activeModule].en}
              </div>
              <h1 className="text-base font-bold text-slate-900 truncate">
                {isAr ? MODULE_LABELS[activeModule].ar : MODULE_LABELS[activeModule].en}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLang(isAr ? 'en' : 'ar')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5 text-indigo-600" />
              <span>{isAr ? 'English' : 'العربية'}</span>
            </button>

            {canAccessModule('sales') && activeModule !== 'sales' && (
              <button
                type="button"
                onClick={() => setActiveModule('sales')}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
                style={{ backgroundColor: state.branding.primaryColor }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t(lang, 'فاتورة مبيعات', 'New Sale')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView state={state} lang={lang} onNavigate={handleSelectModule} />
          )}
          {activeModule === 'products' && (
            <ProductsInventoryView
              key="products"
              state={state}
              lang={lang}
              actor={currentUser}
              initialTab="catalog"
              onUpdateState={onUpdateState}
            />
          )}
          {activeModule === 'inventory' && (
            <ProductsInventoryView
              key="inventory"
              state={state}
              lang={lang}
              actor={currentUser}
              initialTab="warehouses"
              onUpdateState={onUpdateState}
            />
          )}
          {activeModule === 'sales' && (
            <SalesView state={state} lang={lang} actor={currentUser} onUpdateState={onUpdateState} />
          )}
          {activeModule === 'purchases' && (
            <PurchasesView state={state} lang={lang} actor={currentUser} onUpdateState={onUpdateState} />
          )}
          {activeModule === 'partners' && (
            <PartnersView state={state} lang={lang} actor={currentUser} onUpdateState={onUpdateState} />
          )}
          {activeModule === 'accounting' && (
            <AccountingView state={state} lang={lang} actor={currentUser} onUpdateState={onUpdateState} />
          )}
          {activeModule === 'reports' && <ReportsView state={state} lang={lang} />}
          {activeModule === 'settings' && (
            <SettingsLicenseView
              state={state}
              lang={lang}
              actor={currentUser}
              onUpdateState={onUpdateState}
            />
          )}
        </main>
      </div>
    </div>
  );
};

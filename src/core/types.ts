export type Language = 'ar' | 'en';

export type LicenseEdition = 'Starter' | 'Commercial' | 'Enterprise';

export type ErpModuleKey =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'sales'
  | 'purchases'
  | 'partners'
  | 'accounting'
  | 'reports'
  | 'settings';

export type UserRoleId = 'role_admin' | 'role_accountant' | 'role_cashier' | 'role_warehouse';

export interface User {
  id: string;
  username: string;
  fullName: string;
  email: string;
  roleId: UserRoleId;
  passwordHash: string;
  isActive: boolean;
  createdAt: string;
}

export interface RolePermission {
  roleId: UserRoleId;
  nameAr: string;
  nameEn: string;
  modules: ErpModuleKey[];
  canPostFinancials: boolean;
  canManageUsers: boolean;
  canRestoreBackup: boolean;
}

export interface CompanySettings {
  companyName: string;
  legalName: string;
  taxNumber: string;
  address: string;
  phone: string;
  email: string;
  baseCurrency: string;
  invoiceHeader: string;
  invoiceFooter: string;
  defaultTaxRateBps: number; // e.g., 1500 = 15.00%
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY';
}

export interface BrandingSettings {
  displayName: string;
  logoDataUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  theme: 'Light' | 'Dark';
}

export interface CurrencySetting {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
  decimals: number;
  exchangeRateToBase: string; // Decimal string e.g. "3.750000"
  isBase: boolean;
}

export interface NumberingSequence {
  docType: 'SALES' | 'PURCHASE' | 'RETURN_SALE' | 'QUOTATION' | 'RECEIPT' | 'PAYMENT' | 'JOURNAL';
  prefix: string;
  nextNumber: number;
  padding: number;
}

export interface Category {
  id: string;
  nameAr: string;
  nameEn: string;
  parentId: string | null;
  isActive: boolean;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  nameAr: string;
  nameEn: string;
  categoryId: string;
  baseUnit: string;
  altUnit: string;
  altUnitScale: number; // e.g., 12 base units per carton
  purchasePriceMinor: number;
  avgCostMinor: number;
  salePriceMinor: number;
  wholesalePriceMinor: number;
  currencyCode: string;
  reorderLevel: number;
  isActive: boolean;
  lastMovedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Warehouse {
  id: string;
  nameAr: string;
  nameEn: string;
  location: string;
  isActive: boolean;
}

export interface StockBalance {
  productId: string;
  warehouseId: string;
  quantityScaled: number; // Integer quantity in base units
}

export type StockMovementType = 'IN' | 'OUT' | 'ADJUST_IN' | 'ADJUST_OUT' | 'TRANSFER';

export interface StockMovement {
  id: string;
  productId: string;
  warehouseId: string;
  movementType: StockMovementType;
  quantityScaled: number;
  unitScale: number;
  costMinor: number;
  referenceType: string;
  referenceId: string;
  note: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  taxNumber: string;
  openingBalanceMinor: number;
  balanceMinor: number; // Positive = customer owes company
  isActive: boolean;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  taxNumber: string;
  openingBalanceMinor: number;
  balanceMinor: number; // Positive = company owes supplier
  isActive: boolean;
  createdAt: string;
}

export interface PartnerTransaction {
  id: string;
  partnerType: 'Customer' | 'Supplier';
  partnerId: string;
  voucherNumber: string;
  txType: 'INVOICE' | 'RETURN' | 'RECEIPT' | 'PAYMENT' | 'OPENING';
  amountMinor: number;
  currencyCode: string;
  exchangeRate: string;
  cashboxId?: string;
  referenceId: string;
  note: string;
  date: string;
}

export type PaymentMode = 'Cash' | 'Credit' | 'Mixed';
export type InvoiceStatus = 'Posted' | 'PartiallyReturned' | 'Returned' | 'Quotation';

export interface SalesInvoiceItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitScale: number;
  unitName: string;
  unitPriceMinor: number;
  discountMinor: number;
  taxRateBps: number;
  taxMinor: number;
  costMinor: number; // Total COGS for this line
  totalMinor: number;
}

export interface SalesInvoice {
  id: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string;
  warehouseId: string;
  invoiceDate: string;
  currencyCode: string;
  exchangeRate: string;
  paymentMode: PaymentMode;
  cashboxId: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  cogsMinor: number;
  status: InvoiceStatus;
  items: SalesInvoiceItem[];
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface PurchaseInvoiceItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitScale: number;
  unitName: string;
  unitCostMinor: number;
  landedUnitCostMinor: number;
  totalMinor: number;
}

export interface PurchaseInvoice {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  invoiceDate: string;
  currencyCode: string;
  exchangeRate: string;
  paymentMode: PaymentMode;
  cashboxId: string;
  subtotalMinor: number;
  shippingMinor: number;
  otherCostsMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  status: 'Posted' | 'Returned';
  items: PurchaseInvoiceItem[];
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface Cashbox {
  id: string;
  nameAr: string;
  nameEn: string;
  kind: 'Cash' | 'Bank';
  currencyCode: string;
  balanceMinor: number;
}

export interface CashTransaction {
  id: string;
  cashboxId: string;
  transactionType: 'IN' | 'OUT';
  category: 'SALE' | 'PURCHASE' | 'RECEIPT' | 'PAYMENT' | 'EXPENSE' | 'REVENUE' | 'DRAWING' | 'RETURN';
  referenceType: string;
  referenceId: string;
  amountMinor: number;
  currencyCode: string;
  exchangeRate: string;
  transactionDate: string;
  description: string;
}

export interface FinancialVoucher {
  id: string;
  voucherType: 'EXPENSE' | 'REVENUE' | 'DRAWING';
  category: string;
  cashboxId: string;
  amountMinor: number;
  currencyCode: string;
  exchangeRate: string;
  date: string;
  description: string;
  createdBy: string;
}

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';

export interface Account {
  code: string;
  nameAr: string;
  nameEn: string;
  type: AccountType;
  isSystem: boolean;
}

export interface JournalEntryLine {
  accountCode: string;
  accountName: string;
  debitMinor: number;
  creditMinor: number;
  memo: string;
}

export interface JournalEntry {
  id: string;
  entryNumber: string;
  date: string;
  referenceType: string;
  referenceId: string;
  description: string;
  lines: JournalEntryLine[];
  totalDebitMinor: number;
  totalCreditMinor: number;
  createdBy: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  oldValue?: string;
  newValue?: string;
  createdAt: string;
}

export interface LicensePayload {
  licenseId: string;
  customerName: string;
  edition: LicenseEdition;
  issuedAt: string;
  perpetual: true;
  maxDevices: 1;
  deviceFingerprint: string;
  enabledModules: ErpModuleKey[];
  maximumSupportedVersion: string;
}

export interface LicenseActivation {
  payload: LicensePayload;
  signature: string;
  rawToken: string;
  activatedAt: string;
  status: 'Active' | 'Unlicensed' | 'Invalid';
  verificationMode?: 'online' | 'offline';
}

export interface BackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  sizeBytes: number;
  checksum: string;
  note: string;
}

export interface ErpState {
  schemaVersion: number;
  company: CompanySettings;
  branding: BrandingSettings;
  currencies: CurrencySetting[];
  sequences: NumberingSequence[];
  users: User[];
  roles: RolePermission[];
  categories: Category[];
  products: Product[];
  warehouses: Warehouse[];
  stockBalances: StockBalance[];
  stockMovements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  partnerTransactions: PartnerTransaction[];
  salesInvoices: SalesInvoice[];
  purchaseInvoices: PurchaseInvoice[];
  cashboxes: Cashbox[];
  cashTransactions: CashTransaction[];
  financialVouchers: FinancialVoucher[];
  accounts: Account[];
  journalEntries: JournalEntry[];
  auditLogs: AuditLog[];
  license: LicenseActivation | null;
  trustedPublicKeyPem?: string;
  deviceFingerprint: string;
  backups: BackupRecord[];
}

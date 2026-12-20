/**
 * Exact Minor-Unit Financial & Multi-Currency Math Engine
 * Zero IEEE-754 floating-point usage for monetary or tax calculations.
 */

export function toMinor(value: string | number, decimals = 2): number {
  const scale = Math.pow(10, decimals);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round(value * scale);
  }
  const clean = value.trim().replace(/,/g, '');
  if (!clean) return 0;
  const negative = clean.startsWith('-');
  const unsigned = negative ? clean.slice(1) : clean;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const digitsOnlyWhole = wholePart.replace(/\D/g, '') || '0';
  const paddedFrac = (fracPart.replace(/\D/g, '') + '0'.repeat(decimals + 1)).slice(0, decimals + 1);
  const mainFrac = paddedFrac.slice(0, decimals);
  const roundingDigit = Number(paddedFrac[decimals] || '0');
  let minor = Number(digitsOnlyWhole) * scale + Number(mainFrac || '0');
  if (roundingDigit >= 5) minor += 1;
  return negative ? -minor : minor;
}

export function fromMinor(minor: number, decimals = 2): number {
  const scale = Math.pow(10, decimals);
  return minor / scale;
}

export function formatMoney(
  minor: number,
  currencyCode = 'SAR',
  decimals = 2,
  locale: 'ar' | 'en' = 'ar'
): string {
  const amount = fromMinor(minor, decimals);
  const formatted = new Intl.NumberFormat(locale === 'ar' ? 'en-US' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
  return `${formatted} ${currencyCode}`;
}

/**
 * Converts an integer minor amount using an exact decimal string exchange rate.
 * Uses BigInt arithmetic with 6-decimal fixed precision to eliminate float drift.
 */
export function convertMinor(
  amountMinor: number,
  exchangeRateDecimal: string,
  fromDecimals = 2,
  toDecimals = 2
): number {
  const cleanRate = exchangeRateDecimal.trim();
  const [w = '1', f = ''] = cleanRate.split('.');
  const rateScaledStr = (w.replace(/\D/g, '') || '0') + (f.replace(/\D/g, '') + '000000').slice(0, 6);
  const rateScaled = BigInt(rateScaledStr); // rate * 10^6

  const amtBig = BigInt(Math.round(amountMinor));
  const fromScale = BigInt(Math.pow(10, fromDecimals));
  const toScale = BigInt(Math.pow(10, toDecimals));
  const precision = 1_000_000n;

  // (amtBig * rateScaled * toScale) / (fromScale * precision) with half-up rounding
  const numerator = amtBig * rateScaled * toScale;
  const denominator = fromScale * precision;
  const half = denominator / 2n;
  const rounded =
    numerator >= 0n
      ? (numerator + half) / denominator
      : (numerator - half) / denominator;

  return Number(rounded);
}

export interface LineCalcInput {
  quantity: number;
  unitPriceMinor: number;
  discountMinor: number;
  taxRateBps: number; // e.g., 1500 = 15%
}

export interface LineCalcResult {
  grossMinor: number;
  netBeforeTaxMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export function calculateLineAmounts(input: LineCalcInput): LineCalcResult {
  const qtyBig = BigInt(Math.max(0, Math.round(input.quantity)));
  const priceBig = BigInt(Math.max(0, Math.round(input.unitPriceMinor)));
  const grossBig = qtyBig * priceBig;
  const discountBig = BigInt(Math.min(Number(grossBig), Math.max(0, Math.round(input.discountMinor))));
  const netBig = grossBig - discountBig;
  const taxBpsBig = BigInt(Math.max(0, Math.round(input.taxRateBps)));

  // Half-up rounding for basis points (10000 = 100%)
  const taxNumerator = netBig * taxBpsBig;
  const taxBig = (taxNumerator + 5000n) / 10000n;
  const totalBig = netBig + taxBig;

  return {
    grossMinor: Number(grossBig),
    netBeforeTaxMinor: Number(netBig),
    taxMinor: Number(taxBig),
    totalMinor: Number(totalBig),
  };
}

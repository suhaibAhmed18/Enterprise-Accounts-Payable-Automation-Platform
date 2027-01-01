import { Decimal } from 'decimal.js';

// Money is text or Decimal, never a float: 0.1 + 0.2 must be 0.3 on an invoice.
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export type Amount = string | number | Decimal;

export const dec = (value: Amount | null | undefined): Decimal => new Decimal(value ?? 0);
export const sum = (values: Iterable<Amount | null | undefined>): Decimal => {
  let total = new Decimal(0);
  for (const v of values) total = total.plus(v ?? 0);
  return total;
};
/** Rounded to cents, the way it is stored: "17112.40". */
export const cents = (value: Amount): string => dec(value).toFixed(2);
export const same = (a: Amount, b: Amount): boolean => dec(a).toDecimalPlaces(2).eq(dec(b).toDecimalPlaces(2));

/** For people: $17,112.40. Keeps more than two decimals of a unit price when there are some. */
export function showMoney(value: Amount, currency = 'USD', { price = false } = {}): string {
  const d = dec(value);
  const digits = price ? Math.min(Math.max(d.decimalPlaces(), 2), 5) : 2;
  // Intl takes the text as it is, so large amounts do not pass through a float.
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(
    d.toFixed(digits) as unknown as number,
  );
}

/** 10.7 for 46.50 against 42.00. */
export const percentAbove = (actual: Amount, expected: Amount): Decimal =>
  dec(expected).isZero() ? new Decimal(100) : dec(actual).minus(expected).div(dec(expected).abs()).times(100);

export const showPercent = (value: Amount): string => `${dec(value).toDecimalPlaces(1).toString()}%`;
export const showQuantity = (value: Amount): string =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 5 }).format(dec(value).toString() as unknown as number);

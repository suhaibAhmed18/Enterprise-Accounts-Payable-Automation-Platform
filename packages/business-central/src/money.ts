import { Decimal as Base } from 'decimal.js';

/** Business Central keeps up to 38 digits, more than the default precision of decimal.js. */
export const Decimal = Base.clone({ precision: 60, rounding: Base.ROUND_HALF_UP });
export type Decimal = Base;

export const isDecimal = (text: string): boolean => /^-?\d+(\.\d+)?$/.test(text);

/** At least two decimals, and never fewer than the amount has. */
export function asAmount(value: Decimal): string {
  return value.decimalPlaces() <= 2 ? value.toFixed(2) : value.toFixed();
}

export function sum(values: Decimal[]): Decimal {
  return values.reduce((total, value) => total.plus(value), new Decimal(0));
}

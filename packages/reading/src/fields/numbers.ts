import type { Row } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import { parseAmount, UNITS, type Amount } from '../values/amount.js';

/** A number with the words it was read from. */
export type Number = Amount & { token: Token[] };

/** What looks like money in a row. */
export const amountsIn = (row: Row) => row.tokens.map((t) => parseAmount(t.text)).filter((a): a is Amount => a !== null && (a.decimals >= 2 || a.money));

/** Units that are printed right behind a quantity. */
const UNIT = /(?<=\d)[/*]?(?:ea|each|ft|in|lbs?|cs|bx|box|pk|pcs?|hrs?|hours?|gal|yds?|mo|dz|doz|rl|bg|bags?|bdl|sht|c|m|ct|kt|set|st|pr|tons?|tn|sf|lf|sy|cy|oz|qt|ml|kg|days?|wk|[tx*])\.?$/i;

/** Other ways to read a number from a scan. Only used where the multiplication confirms one of them. */
export function otherReadings(tokens: Token[]): Number[] {
  const found: Number[] = [];
  // A dot too faint to see leaves a gap: "4 33".
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    const [left, right] = [token.text, next?.text.replace(UNIT, '') ?? ''];
    const dotted = /^\$?[\d,]+\.$/.test(left) || /^\.\d/.test(right);
    const joined = next && /^\$?[\d,]+\.?$/.test(left) && /^\.?\d{2,4}$/.test(right) ? parseAmount(`${left}${dotted ? '' : '.'}${right}`) : null;
    if (joined && next) found.push({ ...joined, token: [token, next] });
  });
  for (const token of tokens) {
    // "3.300" for 3,300.
    const thousands = /^\d{1,3}\.\d{3}$/.test(token.text) ? parseAmount(token.text.replace('.', ',')) : null;
    if (thousands) found.push({ ...thousands, token: [token] });
    // Letters that look like digits.
    const text = token.text.replace(/(?<=[\dlIOSB])(?:ea|cs|bx|pk|pc|lb|gal|hr|yd|ft|c|m|\u00a2)$/i, '').replace(/[lI|!]/g, '1').replace(/[oOQ]/g, '0').replace(/[sS](?=[\d.]|$)/g, '5').replace(/B/g, '8').replace(/[zZ]/g, '2');
    const amount = text !== token.text && token.text.length < 12 ? parseAmount(text) : null;
    if (amount) found.push({ ...amount, token: [token] });
  }
  return found;
}

/** The number in a cell, whatever unit or flag stands beside it. */
export function numberIn(tokens: Token[] | undefined): Number | null {
  if (!tokens?.length) return null;
  const whole = parseAmount(tokens.map((t) => t.text).join(' '));
  if (whole) return { ...whole, token: tokens };
  const single = tokens.map((t) => ({ token: [t], amount: parseAmount(t.text.replace(UNIT, '')) })).filter((n) => n.amount);
  const best = single.find((n) => n.amount!.decimals >= 2) ?? single.at(-1);
  return best ? { ...best.amount!, token: best.token } : null;
}

/** Whether quantity times price is the amount, also for prices per hundred or thousand and for discounts. */
export function check(quantity: Amount | null, price: Amount | null, amount: Amount | null, unit: string, off: Amount | null): boolean | null {
  if (!quantity || !price || !amount) return null;
  const product = (quantity.units / UNITS) * (price.units / UNITS);
  const target = amount.units / UNITS;
  // The printed price may be rounded, which matters for large quantities.
  const slack = 0.0101 + Math.abs(quantity.units / UNITS) * (price.decimals >= 3 ? 0.00006 : 0.0000001);
  const near = (value: number) => Math.abs(Math.abs(value) - Math.abs(target)) <= slack;
  if (near(product)) return true;
  if (/^(?:c|hu|cwt|100|per 100|\/c)$/.test(unit) && near(product / 100)) return true;
  if (/^(?:m|th|1000|per 1000|\/m)$/.test(unit) && near(product / 1000)) return true;
  if (off && (near(product * (1 - off.units / UNITS / 100)) || near(product - off.units / UNITS))) return true;
  return false;
}

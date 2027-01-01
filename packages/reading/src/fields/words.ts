import type { Token } from '../layout/tokens.js';

/** Words that labels are made of, to put misread ones right ("lnvoice", "Tota1"). Values are never changed. */
const KNOWN = (
  'invoice number date due total subtotal amount balance purchase order customer account terms freight shipping handling delivery ' +
  'sales tax quantity description price extended extension unit units rate hours credit memo note discount payment please remit ' +
  'bill billed sold ship shipped ordered routing federal identification phone email item part product service services charge charges ' +
  'original reference statement surcharge merchandise deposit previous current county state count rated terms notes'
).split(' ');
const KNOWN_SET = new Set(KNOWN);

/** True when one letter was swapped, lost or added. */
export function nearlySame(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

/** A word of the page as it is compared with labels: "P.O.#:" gives "po #". */
export function plainWord(text: string, recognized: boolean): string {
  const word = text
    .toLowerCase()
    .replace(/(?<=[a-z]{2})[.](?=[a-z])/g, ' ')
    .replace(/(?<=[a-z]{2})-(?=[a-z]{2})/g, ' ')
    .replace(/#/g, ' # ')
    .replace(/[^a-z0-9#%&/@ ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (recognized && /^[l1i][do]$/.test(word)) return 'id';
  if (!recognized || word.length < 4 || KNOWN_SET.has(word)) return word;
  const swapped = word.replace(/1/g, 'l').replace(/0/g, 'o').replace(/^l(?=n)/, 'i');
  if (KNOWN_SET.has(swapped)) return swapped;
  if (word.length < 5 || /\d{2}/.test(word)) return word;
  // A lost or added letter is only trusted in longer words: "count" is not "county".
  return KNOWN.find((known) => known.length >= 5 && (known.length === swapped.length || swapped.length > 6) && nearlySame(known, swapped)) ?? word;
}

export const phraseOf = (tokens: Token[], recognized: boolean) => tokens.map((t) => plainWord(t.text, recognized)).filter(Boolean).join(' ');

/** A company name without case, punctuation and legal form, for comparing. */
export const nameKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['\u2019.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:the|inc|incorporated|llc|llp|lp|ltd|limited|corp|corporation|co|company|pllc|pc|na)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** From 0 to 1, by the pairs of letters two texts share. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const pairs = (text: string) => {
    const counts = new Map<string, number>();
    for (let i = 0; i < text.length - 1; i++) counts.set(text.slice(i, i + 2), (counts.get(text.slice(i, i + 2)) ?? 0) + 1);
    return counts;
  };
  const [x, y] = [pairs(a), pairs(b)];
  let shared = 0;
  for (const [pair, count] of x) shared += Math.min(count, y.get(pair) ?? 0);
  return (2 * shared) / Math.max(1, a.length + b.length - 2);
}

export const sameCompany = (a: string, b: string) => {
  const [x, y] = [nameKey(a), nameKey(b)];
  if (!x || !y) return false;
  return x === y || likeness(x, y) > 0.85 || (Math.min(x.length, y.length) >= 6 && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)));
};

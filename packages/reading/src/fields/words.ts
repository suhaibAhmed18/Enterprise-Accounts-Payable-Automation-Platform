import type { Token } from '../layout/tokens.js';

/** Words that labels are made of, to put misread ones right ("lnvoice", "Tota1"). Values are never changed. */
const KNOWN = (
  'invoice number date due total subtotal amount balance purchase order customer account terms freight shipping handling delivery ' +
  'sales tax quantity description price extended extension unit units rate hours credit memo note discount payment please remit ' +
  'bill billed sold ship shipped ordered routing federal identification phone email item part product service services charge charges ' +
  'original reference statement surcharge merchandise deposit previous current county state count rated terms notes details extension ' +
  'material materials employee received issued dated telephone equipment activity catalog backordered detail products activity labor rental usage'
).split(' ');
/** Short words that only the head of a list is full of; elsewhere they would be found in too many other words. */
const HEADS = 'qty rate unit item part each cost hrs uom disc ext net list line code sku total price amt hours date days tax'.split(' ');

/** Letters that look alike in a scan become one: "Tofa1" and "Total" come out the same. */
const shapeOfWord = (word: string) =>
  word
    .replace(/ri|r1/g, 'n')
    .replace(/rn|nn/g, 'm')
    .replace(/cl/g, 'd')
    .replace(/vv/g, 'w')
    .replace(/[il1|!j]/g, 'l')
    .replace(/[o0qg]/g, 'o')
    .replace(/[tf]/g, 't')
    .replace(/[ce]/g, 'c')
    .replace(/[hbk8]/g, 'h')
    .replace(/[vyu]/g, 'v')
    .replace(/[s5]/g, 's')
    .replace(/[z2]/g, 'z');

/** Whether two words can only be told apart by letters that look alike. */
export const looksSame = (a: string, b: string) => a !== b && shapeOfWord(a) === shapeOfWord(b);

const byShape = (words: string[]) => {
  const shapes = new Map<string, string>();
  for (const word of words) shapes.set(shapeOfWord(word), word);
  return shapes;
};
const KNOWN_SET = new Set([...KNOWN, ...HEADS]);
const KNOWN_SHAPES = byShape(KNOWN.filter((word) => word.length >= 5));
const HEAD_SHAPES = byShape(HEADS);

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

/** The label word a misread word most likely is, or the word itself. */
function mended(word: string): string {
  const shape = shapeOfWord(word);
  const exact = KNOWN_SHAPES.get(shape);
  if (exact) return exact;
  // One more wrong letter is only trusted in longer words: "count" is not "county".
  if (shape.length < 6 || /\d{2}/.test(word)) return word;
  for (const [known, name] of KNOWN_SHAPES) if (known.length >= 6 && nearlySame(known, shape)) return name;
  return word;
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
  if (!recognized || KNOWN_SET.has(word)) return word;
  if (/^[l1i][do]$/.test(word)) return 'id';
  return word.length < 5 ? word : mended(word);
}

/** The same for a word over a column, where short words can be put right as well. */
export const headWord = (text: string, recognized: boolean) => {
  const word = plainWord(text, recognized);
  return recognized && word.length >= 3 && !KNOWN_SET.has(word) ? (HEAD_SHAPES.get(shapeOfWord(word)) ?? word) : word;
};

export const phraseOf = (tokens: Token[], recognized: boolean, read = plainWord) => tokens.map((t) => read(t.text, recognized)).filter(Boolean).join(' ');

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

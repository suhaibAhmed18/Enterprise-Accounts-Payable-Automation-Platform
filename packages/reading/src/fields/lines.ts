import { unite, type Token } from '../layout/tokens.js';
import type { ReadLine } from '../types.js';
import { moneyText, parseAmount, plainNumber, type Amount } from '../values/amount.js';
import { parseDate } from '../values/date.js';
import type { Cut } from './borders.js';
import { round } from './candidates.js';
import type { Column, ColumnKind } from './columns.js';
import { sureness, type Context } from './context.js';
import { check, numberIn, otherReadings, type Number } from './numbers.js';
import { roleOf } from './roles.js';
import { phraseOf } from './words.js';

export interface Item {
  line: ReadLine;
  amount: Amount | null;
  /** Whether quantity times price gives the amount; null when one of them is missing. */
  agrees: boolean | null;
  /** False when a column of the page has no value on this line, or its text could hardly be read. */
  complete: boolean;
  /** The words of its numbers, which are worth another look when they do not multiply. */
  numbers: Token[];
  tokens: Token[];
}

interface Draft {
  cuts: Cut[];
  anchor: Cut;
}

/** Puts the rows of a list together into its lines. */
export function itemsOf(context: Context, cuts: Cut[], columns: Column[]): Item[] {
  const column = (kind: ColumnKind) => columns.find((c) => c.kind === kind);
  const money = column('amount') ?? column('price');
  const isAnchor = (c: Cut) => {
    const value = numberIn(c.cells.get(money!));
    if (!value) return false;
    if (value.decimals >= 2 || value.money) return true;
    // Whole dollars count when the row also looks like a line in its other columns.
    return (['quantity', 'price'] as const).some((kind) => columns.some((k) => k.kind === kind && numberIn(c.cells.get(k))));
  };
  const anchors = cuts.map((c, i) => (isAnchor(c) ? i : -1)).filter((i) => i >= 0);
  const drafts: Draft[] = anchors.map((i) => ({ cuts: [cuts[i]!], anchor: cuts[i]! }));
  // Rows between two lines belong to the nearer one.
  for (let a = 0; a <= anchors.length; a++) {
    const from = a === 0 ? 0 : anchors[a - 1]! + 1;
    const to = a === anchors.length ? cuts.length : anchors[a]!;
    if (from >= to) continue;
    const above = drafts[a - 1];
    const below = drafts[a];
    let border = above ? to : from;
    if (above && below) {
      const bases = cuts.slice(from - 1, to + 1).map((c) => c.row.base);
      const gaps = bases.slice(1).map((base, i) => base - bases[i]!);
      const widest = Math.max(...gaps);
      if (widest > Math.min(...gaps) * 1.12) border = from + gaps.indexOf(widest);
    }
    above?.cuts.push(...cuts.slice(from, border));
    below?.cuts.unshift(...cuts.slice(border, to));
  }
  return drafts.map((draft) => itemOf(context, draft, columns)).filter((item): item is Item => item !== null);
}

interface Numbers {
  quantity: Number | null;
  price: Number | null;
  amount: Number | null;
  /** Whether they multiply; null when one is missing. */
  agrees: boolean | null;
}

/** Reads the numbers of a line and lets the multiplication settle what is unclear about them. */
function numbersOf(context: Context, cells: (kind: ColumnKind) => Token[]): Numbers {
  const unit = phraseOf(cells('unit'), false);
  const off = numberIn(cells('discount'));
  const fits = (n: Numbers) => check(n.quantity, n.price, n.amount, unit, off);
  let found: Numbers = { quantity: numberIn(cells('quantity')) ?? numberIn(cells('ordered')), price: numberIn(cells('price')), amount: numberIn(cells('amount')), agrees: null };
  if (fits(found) === false) {
    // Shipped and ordered can stand in columns nobody labeled clearly.
    const other = [...cells('ordered'), ...cells('other')].map((t) => numberIn([t])).find((quantity) => quantity && fits({ ...found, quantity }));
    if (other) found.quantity = other;
  }
  if (context.recognized && !fits(found)) {
    const ways = (now: Number | null, kind: ColumnKind) => [...(now ? [now] : []), ...otherReadings(cells(kind))];
    const readings = ways(found.quantity, 'quantity').flatMap((quantity) => ways(found.price, 'price').flatMap((price) => ways(found.amount, 'amount').map((amount) => ({ quantity, price, amount, agrees: null }))));
    found = readings.find(fits) ?? found;
  }
  // The line beside a column can end up as one more digit: "542.667".
  if (context.recognized && found.amount?.decimals === 3) found.amount = { ...found.amount, ...parseAmount(found.amount.text.slice(0, -1))! };
  found.agrees = fits(found);
  const { quantity, price, amount } = found;
  // Credits print the minus on the amount and often leave it out of the quantity.
  if (found.agrees && quantity!.units > 0 && price!.units > 0 && amount!.units < 0) found.quantity = { ...quantity!, units: -quantity!.units, text: `-${quantity!.text}` };
  return found;
}

function itemOf(context: Context, { cuts, anchor }: Draft, columns: Column[]): Item | null {
  const cells = (kind: ColumnKind) => columns.filter((c) => c.kind === kind).flatMap((c) => anchor.cells.get(c) ?? []);
  const words = (kind: ColumnKind) => columns.filter((c) => c.kind === kind).flatMap((c) => cuts.flatMap((cut) => cut.cells.get(c) ?? []));

  const { quantity, price, amount, agrees } = numbersOf(context, cells);
  let item = words('item').filter((t) => /[a-z0-9]/i.test(t.text));
  let name = cuts.flatMap((c) => columns.filter((k) => k.kind === 'description').flatMap((k) => c.cells.get(k) ?? []).map((token) => ({ token, row: c.row })));
  if (!quantity && !price && amount && columns.length > 2) {
    // A plain charge among lines with hours: its text may begin under another column.
    const text = anchor.row.tokens.filter((t) => !amount.token.includes(t) && /[a-z]/i.test(t.text));
    if (text.length > name.filter((n) => n.row === anchor.row).length) {
      name = [...text.map((token) => ({ token, row: anchor.row })), ...name.filter((n) => n.row !== anchor.row)];
      item = [];
    }
  }
  const detail = new Set(cuts.filter((c) => c !== anchor && isDetail(phraseOf(c.row.tokens, context.recognized))).map((c) => c.row));
  name = name.filter((n) => !detail.has(n.row));
  let description = name.map((n) => n.token.text).join(' ');
  // Scans rarely show the difference between "lb" and "Ib", or "II" and "Il".
  if (context.recognized) description = description.replace(/(?<=\d ?)[I1|]b(?=s?\b)/g, 'lb').replace(/\b(?:Il|lI)\b/g, 'II').replace(/(?<=\d )0Z\b/g, 'OZ');
  if (!/[a-z]/i.test(description) && item.length) {
    description = item.map((t) => t.text).join(' ');
    item = [];
  }
  if (!description && !amount && !price) return null;
  if (!description && !item.length && !quantity) return null;
  if (roleOf(phraseOf(anchor.row.tokens.filter((t) => !parseAmount(t.text)), context.recognized), context.taught) && !quantity) return null;
  const itemNumber = item.filter((t) => !detail.has(cuts.find((c) => c.row.tokens.includes(t))!.row)).map((t) => t.text).join(' ');

  const numbers = [amount, price, quantity].filter((n) => n !== null);
  const tokens = [...new Set([...numbers.flatMap((n) => n.token), ...name.map((n) => n.token), ...item])];
  const sure = sureness(numbers.flatMap((n) => n.token));
  // A column without its value is a sign of trouble; a column the page does not have is not.
  const gaps = (['quantity', 'price', 'amount'] as const).filter((kind) => columns.some((c) => c.kind === kind) && !{ quantity, price, amount }[kind]).length;
  const base = agrees === true ? 0.97 : agrees === false ? 0.45 : gaps ? 0.55 : amount ? 0.82 : 0.6;
  const box = unite(tokens.map((t) => t.box));
  // The numbers decide how sure a line is, unless a word of its text could hardly be read.
  const legible = sureness([...name.map((n) => n.token), ...item]) >= 0.62;
  const confidence = round(base * (agrees === true ? Math.max(sure, 0.9) : sure));
  return {
    line: {
      description,
      ...(itemNumber && !parseDate(itemNumber) ? { itemNumber } : {}),
      quantity: quantity ? plainNumber(quantity) : null,
      unitPrice: price ? price.text.replace(/(\.\d{2}\d*?)0+$/, '$1') : null,
      amount: amount ? (amount.decimals < 2 ? moneyText(amount.units) : amount.text) : null,
      confidence: legible ? confidence : Math.min(confidence, 0.75),
      ...(box ? { box } : {}),
    },
    amount,
    agrees,
    complete: gaps === 0 && legible,
    numbers: numbers.flatMap((n) => n.token),
    tokens,
  };
}

const isDetail = (phrase: string) => /^(?:s\/n|sn|serial|ser|lot|batch|exp|expires|tracking|upc|ndc|hts|country of origin|coo|backordered|b\/o)\b/.test(phrase);

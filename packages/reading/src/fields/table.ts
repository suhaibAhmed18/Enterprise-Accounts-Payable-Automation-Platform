import type { Row } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import { parseAmount } from '../values/amount.js';
import { cut, setBounds, settleNumbers } from './borders.js';
import { headAt, type Column } from './columns.js';
import type { Context } from './context.js';
import { itemsOf, type Item } from './lines.js';
import { amountsIn, numberIn } from './numbers.js';
import { roleOf } from './roles.js';
import { phraseOf } from './words.js';

export interface Goods {
  items: Item[];
  /** Rows of the list with their heads, where header fields are not looked for. */
  rows: Set<Row>;
}

/** Finds the lists of goods on all pages and reads their lines. */
export function readGoods(context: Context): Goods {
  const rows = new Set<Row>();
  const items: Item[] = [];
  const all = context.rows;
  let columns: Column[] | null = null;
  let open = false;
  let page = 0;
  for (let i = 0; i < all.length; ) {
    const row = all[i]!;
    const head = headAt(all, i, context.recognized);
    if (head) {
      head.rows.forEach((r) => rows.add(r));
      columns = head.columns;
      i += head.rows.length;
      open = true;
      page = row.page;
    } else if (columns && open && row.page > page) {
      // The list goes on without a new head: skip the top of the page up to the first line that fits.
      page = row.page;
      const next = all.slice(i).findIndex((r, k) => r.page === page && (looksLikeLine(context, r, columns!) || headAt(all, i + k, context.recognized) !== null));
      if (next < 0) {
        i = endOfPage(all, i);
        continue;
      }
      i += next;
      if (headAt(all, i, context.recognized)) continue;
    } else {
      i++;
      continue;
    }
    const { body, ended } = bodyFrom(context, all, i, columns!);
    setBounds(columns!, body, head?.rows ?? []);
    for (const r of body) rows.add(r);
    const cuts = body.map((r) => cut(r, columns!));
    settleNumbers(columns!, cuts);
    items.push(...itemsOf(context, cuts, columns!));
    i += body.length;
    if (ended) open = false;
  }
  return { items, rows };
}

const endOfPage = (rows: Row[], from: number) => {
  const end = rows.findIndex((r, i) => i >= from && r.page > rows[from]!.page);
  return end < 0 ? rows.length : end;
};

function looksLikeLine(context: Context, row: Row, columns: Column[]): boolean {
  if (!amountsIn(row).length || roleOf(phraseOf(row.tokens, context.recognized), context.taught)) return false;
  const cells = cut(row, columns).cells;
  const money = columns.find((c) => c.kind === 'amount') ?? columns.find((c) => c.kind === 'price');
  const name = columns.find((c) => c.kind === 'description') ?? columns.find((c) => c.kind === 'item');
  const value = money && numberIn(cells.get(money));
  return !!value && value.decimals > 0 && (!name || (cells.get(name)?.length ?? 0) > 0);
}

/** Rows up to the totals, the next head or the foot of the page. */
function bodyFrom(context: Context, all: Row[], start: number, columns: Column[]): { body: Row[]; ended: boolean } {
  const body: Row[] = [];
  const page = all[start]?.page;
  const plenty = columns.some((c) => c.kind === 'quantity') && columns.some((c) => c.kind === 'price');
  for (let i = start; i < all.length && all[i]!.page === page; i++) {
    const row = all[i]!;
    const before = all[i - 1]!;
    if (i > start && headAt(all, i, context.recognized)) return { body, ended: false };
    const phrase = phraseOf(row.tokens, context.recognized);
    const amounts = amountsIn(row);
    const role = rowRole(context, row);
    if (role) {
      // Freight or a fee can also be one of the lines; then it has a quantity and a price like them.
      const asLine = plenty && amounts.length >= 2 && !/^(?:subtotal|total|paid|previous|ignore|tax)$/.test(role);
      if (role === 'page') return { body, ended: false };
      // Labor can have a sum of its own before the parts begin.
      if (!asLine && role === 'subtotal' && goesOn(context, all, i + 1, columns)) continue;
      if (!asLine && amounts.length) return { body, ended: true };
      if (!asLine && /total|balance|due/.test(phrase) && !amounts.length && row.cells.length <= 2 && row.tokens.length <= 4) return { body, ended: true };
    }
    if (/^(?:continued|carried forward|page \d+|see next page|.*continued on (?:next|following|page).*)/.test(phrase)) return { body, ended: false };
    // A speck that was taken for a word is no reason to stop.
    if (context.recognized && row.tokens.length <= 2 && row.tokens.every((t) => t.confidence < 0.6 && !/\d/.test(t.text))) {
      body.push(row);
      continue;
    }
    if (!amounts.length) {
      const last = body.at(-1);
      const gap = row.base - before.base;
      const sentence = row.tokens.length > 9 && row.cells.length === 1 && spans(row, columns) > 2;
      // "Signature" can also be the last word of a long description, close under it.
      if (last && (gap > 3.2 * Math.max(row.size, context.size) || sentence || (gap > 1.7 * row.size && closing(phrase)))) return { body, ended: true };
    }
    body.push(row);
  }
  return { body, ended: false };
}

/** Whether more lines follow before the totals. */
function goesOn(context: Context, all: Row[], from: number, columns: Column[]): boolean {
  for (let i = from; i < Math.min(all.length, from + 6) && all[i]!.page === all[from]!.page; i++) {
    const row = all[i]!;
    const role = rowRole(context, row);
    if (role && amountsIn(row).length) return false;
    if (amountsIn(row).length >= 2 && looksLikeLine(context, row, columns)) return true;
  }
  return false;
}

/** What a row at the foot of the list means, if it is not a line. Only the words in front of the amount count. */
export function rowRole(context: Context, row: Row): ReturnType<typeof roleOf> {
  const words: Token[] = [];
  for (const token of row.tokens) {
    const amount = parseAmount(token.text);
    if (amount && (amount.decimals || amount.money)) break;
    words.push(token);
  }
  const whole = roleOf(phraseOf(words, context.recognized), context.taught);
  if (whole || !words.length) return whole;
  // Notes can stand to the left of the totals.
  const last = row.cells.filter((cell) => words.some((w) => cell.tokens.includes(w))).at(-1);
  return last ? roleOf(phraseOf(last.tokens.filter((t) => words.includes(t)), context.recognized), context.taught) : null;
}

const closing = (phrase: string) => /^(?:thank you|thanks|please|terms|notes?|remit|payment|make check|comments?|all (?:claims|sales|returns)|returns|a (?:service|finance) charge|we appreciate|questions|bank|ach|wire|for questions|if you have|received by|signature|customer signature|authorized)\b/.test(phrase);

/** Over how many columns the words of a row run. */
const spans = (row: Row, columns: Column[]) => columns.filter((c) => row.tokens.some((t) => t.right > c.x && t.x < c.right)).length;

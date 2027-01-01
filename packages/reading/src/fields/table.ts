import type { Row } from '../layout/rows.js';
import { unite, type Token } from '../layout/tokens.js';
import { parseAmount, plainNumber, UNITS, type Amount } from '../values/amount.js';
import { parseDate } from '../values/date.js';
import type { ReadLine } from '../types.js';
import { round } from './candidates.js';
import { headAt, type Column, type ColumnKind } from './columns.js';
import { sureness, type Context } from './context.js';
import { roleOf } from './roles.js';
import { phraseOf, plainWord } from './words.js';

export interface Item {
  line: ReadLine;
  amount: Amount | null;
  /** Whether quantity times price gives the amount; null when one of them is missing. */
  agrees: boolean | null;
  /** False when a column of the page has no value on this line. */
  complete: boolean;
  tokens: Token[];
}

export interface Goods {
  items: Item[];
  /** Rows of the list with their heads, where header fields are not looked for. */
  rows: Set<Row>;
}

interface Cut {
  row: Row;
  cells: Map<Column, Token[]>;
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

const amountsIn = (row: Row) => row.tokens.map((t) => parseAmount(t.text)).filter((a): a is Amount => a !== null && (a.decimals >= 2 || a.money));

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
    if (!amounts.length) {
      const last = body.at(-1);
      const gap = row.base - before.base;
      const sentence = row.tokens.length > 9 && row.cells.length === 1 && spans(row, columns) > 2;
      if (last && (gap > 3.2 * row.size || sentence || closing(phrase))) return { body, ended: true };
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

/**
 * Lets the multiplication decide which columns hold the quantity and the price, when the heads leave it open:
 * of "List", "Net" and "Week" it is the one that gives the amounts.
 */
function settleNumbers(columns: Column[], cuts: Cut[]): void {
  const of = (kind: ColumnKind) => columns.find((c) => c.kind === kind);
  const lines = cuts.filter((c) => amountsIn(c.row).length);
  if (!lines.length) return;
  if (!of('description')) {
    const letters = (column: Column) => cuts.reduce((total, c) => total + textLength(c.cells.get(column)), 0) / lines.length;
    const text = columns.filter((c) => c.kind === 'other' || c.kind === 'item').sort((a, b) => letters(b) - letters(a))[0];
    if (text && letters(text) >= 6) text.kind = 'description';
  }
  const [quantity, price, unit, discount] = [of('quantity'), of('price'), of('unit'), of('discount')];
  const fit = (q: Column | undefined, p: Column | undefined, a: Column | undefined) => {
    if (!q || !p || !a) return 0;
    const hits = lines.filter((c) => check(numberIn(c.cells.get(q)), numberIn(c.cells.get(p)), numberIn(c.cells.get(a)), phraseOf(unit ? (c.cells.get(unit) ?? []) : [], false), discount ? numberIn(c.cells.get(discount)) : null)).length;
    return hits / lines.length;
  };
  // "No." over codes is the number of the item, over 1, 2, 3 that of the line.
  const counter = of('line');
  if (counter && !of('item')) {
    const codes = lines.filter((c) => (c.cells.get(counter) ?? []).some((t) => /[a-z]/i.test(t.text) || t.text.length > 3)).length;
    if (codes > lines.length / 2) counter.kind = 'item';
  }
  const amount = of('amount');
  const now = fit(quantity, price, amount);
  if (now >= 0.6) return;
  const numbers = columns.filter((c) => ['quantity', 'ordered', 'price', 'other', 'unit'].includes(c.kind));
  let best = { fit: Math.max(now, 0.55), q: quantity, p: price, a: amount };
  for (const a of amount ? [amount] : numbers) {
    for (const q of numbers) {
      for (const p of numbers) {
        // The amount stands to the right of its price, which also tells the two apart when the quantity is one.
        if (q === p || p === a || q === a || q.kind === 'price' || (!amount && a.x < p.x)) continue;
        const value = fit(q, p, a);
        if (value > best.fit) best = { fit: value, q, p, a };
      }
    }
  }
  if (best.q !== quantity || best.p !== price || best.a !== amount) {
    if (quantity && quantity !== best.q) quantity.kind = 'ordered';
    if (price && price !== best.p) price.kind = 'other';
    best.q!.kind = 'quantity';
    best.p!.kind = 'price';
    best.a!.kind = 'amount';
  } else if (!amount && price && (!quantity || !/unit|each|rate|per/.test(price.phrase))) {
    // The only money on a line is what the line costs, unless the head says it is for one.
    price.kind = 'amount';
  }
}

const textLength = (tokens: Token[] | undefined) => (tokens ?? []).reduce((total, t) => total + (/[a-z]{2}/i.test(t.text) ? t.text.length : 0), 0);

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

/** Puts the borders between columns into the widest white gap between their heads. */
function setBounds(columns: Column[], body: Row[], heads: Row[]): void {
  const lines = body.filter((row) => amountsIn(row).length);
  // A border must not cut a head, so heads weigh more than a word that runs over.
  const tokens = [...(lines.length ? lines : body), ...heads, ...heads, ...heads].flatMap((row) => row.tokens);
  for (let i = 0; i < columns.length; i++) {
    const column = columns[i]!;
    if (i === 0) column.from = -Infinity;
    const next = columns[i + 1];
    if (!next) {
      column.to = Infinity;
      break;
    }
    const low = (column.x + Math.min(column.right, next.x)) / 2;
    const high = Math.max(low, (Math.max(next.x, column.right) + next.right) / 2);
    const border = whitest(tokens, low, high, next);
    column.to = border;
    next.from = border;
  }
}

function whitest(tokens: Token[], low: number, high: number, next: Column): number {
  const edges = [low, high, ...tokens.flatMap((t) => [t.x, t.right]).filter((x) => x > low && x < high)].sort((a, b) => a - b);
  let best = { at: (low + high) / 2, crossed: Infinity, width: 0 };
  for (let i = 1; i < edges.length; i++) {
    const at = (edges[i - 1]! + edges[i]!) / 2;
    const width = edges[i]! - edges[i - 1]!;
    if (width < 0.5) continue;
    const crossed = tokens.filter((t) => t.x < at && t.right > at).length;
    // Numbers stand at the right edge of their column, so of two equal gaps the left one is the border.
    const better = crossed < best.crossed || (crossed === best.crossed && width > best.width * 1.05);
    if (better) best = { at: at > next.right ? next.x : at, crossed, width };
  }
  return best.at;
}

function cut(row: Row, columns: Column[]): Cut {
  const cells = new Map<Column, Token[]>();
  for (const token of row.tokens) {
    const middle = (token.x + token.right) / 2;
    const column = columns.find((c) => middle >= c.from && middle < c.to) ?? columns.at(-1)!;
    cells.set(column, [...(cells.get(column) ?? []), token]);
  }
  return { row, cells };
}

const UNIT = /(?<=\d)[/*]?(?:ea|each|ft|in|lbs?|cs|bx|box|pk|pcs?|hrs?|hours?|gal|yds?|mo|dz|doz|rl|bg|bags?|bdl|sht|c|m|ct|kt|set|st|pr|tons?|tn|sf|lf|sy|cy|oz|qt|ml|kg|days?|wk|[tx*])\.?$/i;

/** Other ways to read a number from a scan. Only used where the multiplication confirms one of them. */
function otherReadings(tokens: Token[]): (Amount & { token: Token[] })[] {
  const found: (Amount & { token: Token[] })[] = [];
  // A dot too faint to see leaves a gap: "4 33".
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    const joined = next && /^\$?[\d,]+$/.test(token.text) && /^\d{2,4}$/.test(next.text) ? parseAmount(`${token.text}.${next.text}`) : null;
    if (joined) found.push({ ...joined, token: [token, next!] });
  });
  // Letters that look like digits.
  for (const token of tokens) {
    const text = token.text.replace(/(?<=[\dlIO])(?:ea|cs|bx|pk|pc|lb|gal|hr|yd|ft|c|m)$/i, '').replace(/[lI|!]/g, '1').replace(/[oOQ]/g, '0').replace(/[sS](?=[\d.]|$)/g, '5').replace(/B/g, '8').replace(/[zZ]/g, '2');
    const amount = text !== token.text && /\d/.test(token.text) ? parseAmount(text) : null;
    if (amount) found.push({ ...amount, token: [token] });
  }
  return found;
}

/** The number in a cell, whatever unit or flag stands beside it. */
function numberIn(tokens: Token[] | undefined): (Amount & { token: Token[] }) | null {
  if (!tokens?.length) return null;
  const whole = parseAmount(tokens.map((t) => t.text).join(' '));
  if (whole) return { ...whole, token: tokens };
  const single = tokens.map((t) => ({ token: [t], amount: parseAmount(t.text.replace(UNIT, '')) })).filter((n) => n.amount);
  const best = single.find((n) => n.amount!.decimals >= 2) ?? single.at(-1);
  return best ? { ...best.amount!, token: best.token } : null;
}

interface Draft {
  cuts: Cut[];
  anchor: Cut;
}

function itemsOf(context: Context, cuts: Cut[], columns: Column[]): Item[] {
  const column = (kind: ColumnKind) => columns.find((c) => c.kind === kind);
  const money = column('amount') ?? column('price');
  const isAnchor = (c: Cut) => {
    const value = numberIn(c.cells.get(money!));
    if (!value) return false;
    if (value.decimals >= 2 || value.money) return true;
    // Whole dollars count when the row also looks like a line in its other columns.
    return !!numberIn(c.cells.get(column('quantity')!)) || !!numberIn(c.cells.get(column('price')!));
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

function itemOf(context: Context, { cuts, anchor }: Draft, columns: Column[]): Item | null {
  const cells = (kind: ColumnKind) => columns.filter((c) => c.kind === kind).flatMap((c) => anchor.cells.get(c) ?? []);
  const words = (kind: ColumnKind) => columns.filter((c) => c.kind === kind).flatMap((c) => cuts.flatMap((cut) => cut.cells.get(c) ?? []));

  let amount = numberIn(cells('amount'));
  let price = numberIn(cells('price'));
  let quantity = numberIn(cells('quantity'));
  const unit = phraseOf(cells('unit'), false);
  const off = numberIn(cells('discount'));

  let item = words('item').filter((t) => /[a-z0-9]/i.test(t.text));
  // Quantities can be printed in the column of the unit, or the other way around.
  if (!quantity) quantity = numberIn(cells('ordered'));
  const agrees = check(quantity, price, amount, unit, off);
  if (agrees === false) {
    const other = [...cells('ordered'), ...cells('other')].map((t) => numberIn([t])).find((n) => n && check(n, price, amount, unit, off));
    if (other) quantity = other;
  }
  if (context.recognized && !check(quantity, price, amount, unit, off)) {
    const ways = (now: (Amount & { token: Token[] }) | null, kind: ColumnKind) => [...(now ? [now] : []), ...otherReadings(cells(kind))];
    search: for (const q of ways(quantity, 'quantity')) for (const p of ways(price, 'price')) for (const a of ways(amount, 'amount')) {
      if (!check(q, p, a, unit, off)) continue;
      [quantity, price, amount] = [q, p, a];
      break search;
    }
  }
  const settled = check(quantity, price, amount, unit, off);

  let name = cuts.flatMap((c) => columns.filter((k) => k.kind === 'description').flatMap((k) => c.cells.get(k) ?? []).map((token) => ({ token, row: c.row })));
  const detail = new Set(cuts.filter((c) => c !== anchor && isDetail(phraseOf(c.row.tokens, context.recognized))).map((c) => c.row));
  name = name.filter((n) => !detail.has(n.row));
  let description = name.map((n) => n.token.text).join(' ');
  // Scans rarely show the difference between "lb" and "Ib".
  if (context.recognized) description = description.replace(/(?<=\d ?)[I1|]b(?=s?\b)/g, 'lb');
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
  const base = settled === true ? 0.97 : settled === false ? 0.45 : gaps ? 0.55 : amount ? 0.82 : 0.6;
  const box = unite(tokens.map((t) => t.box));
  return {
    line: {
      description,
      ...(itemNumber && !parseDate(itemNumber) ? { itemNumber } : {}),
      quantity: quantity ? plainNumber(quantity) : null,
      unitPrice: price ? price.text : null,
      amount: amount ? amount.text : null,
      confidence: round(base * (settled === true ? Math.max(sure, 0.9) : sure)),
      ...(box ? { box } : {}),
    },
    amount,
    agrees: settled,
    complete: gaps === 0,
    tokens,
  };
}

const isDetail = (phrase: string) => /^(?:s\/n|sn|serial|ser|lot|batch|exp|expires|tracking|upc|ndc|hts|country of origin|coo|backordered|b\/o)\b/.test(phrase);

/** Whether quantity times price is the amount, also for prices per hundred or thousand and for discounts. */
function check(quantity: Amount | null, price: Amount | null, amount: Amount | null, unit: string, off: Amount | null): boolean | null {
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

/** Lines of an invoice without a head over its list: rows above the totals that end in an amount. */
export function readLooseGoods(context: Context): Goods {
  const items: Item[] = [];
  const rows = new Set<Row>();
  for (const row of context.rows) {
    const title = context.rows[row.index - 1];
    const role = rowRole(context, row);
    const numbers = row.tokens.map((token) => ({ token, amount: parseAmount(token.text) })).filter((n) => n.amount !== null) as { token: Token; amount: Amount }[];
    const last = numbers.at(-1);
    if (role === 'subtotal' || role === 'total') {
      if (last && items.length) break;
      continue;
    }
    if (!last || last.amount.decimals !== 2 || last.token !== row.tokens.at(-1) || role) continue;
    const front = row.tokens.filter((t) => !numbers.some((n) => n.token === t));
    let text = front.map((t) => t.text).join(' ').replace(/(?:^| )[@xX=$](?= |$)/g, ' ').trim();
    // On a receipt the name stands over its numbers.
    const named = !/[a-z]{3}/i.test(text) && numbers.length >= 2 && title && title.page === row.page && row.base - title.base < 2 * row.size && !amountsIn(title).length && !rows.has(title);
    if (named) text = title.tokens.map((t) => t.text).join(' ');
    if (!/[a-z]{3}/i.test(text) || context.labelsOf.get(row)!.some((l) => l.from === 0 && l.kind !== 'other')) continue;
    let pair: [Amount, Amount] | null = null;
    const rest = numbers.slice(0, -1);
    for (const a of rest) for (const b of rest) if (a !== b && a.amount.decimals <= b.amount.decimals && check(a.amount, b.amount, last.amount, '', null)) pair ??= [a.amount, b.amount];
    const box = unite([...(named ? title.tokens : []), ...row.tokens].map((t) => t.box));
    const description = pair || named ? text : row.tokens.slice(0, -1).map((t) => t.text).join(' ').replace(/\s*\$$/, '');
    items.push({
      line: {
        description,
        quantity: pair ? plainNumber(pair[0]) : null,
        unitPrice: pair ? pair[1].text : null,
        amount: last.amount.text,
        confidence: round((pair ? 0.85 : 0.6) * sureness([last.token])),
        ...(box ? { box } : {}),
      },
      amount: last.amount,
      agrees: pair ? true : null,
      complete: true,
      tokens: row.tokens,
    });
    rows.add(row);
    if (named) rows.add(title);
  }
  return { items, rows };
}

export const isWord = (token: Token) => /[a-z]{2}/i.test(plainWord(token.text, false));

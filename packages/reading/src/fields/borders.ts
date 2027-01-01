import type { Row } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import type { Column, ColumnKind } from './columns.js';
import { amountsIn, check, numberIn } from './numbers.js';
import { phraseOf } from './words.js';

/** A row of the list with its words sorted into the columns. */
export interface Cut {
  row: Row;
  cells: Map<Column, Token[]>;
}

/** Puts the borders between columns into the widest white gap between their heads. */
export function setBounds(columns: Column[], body: Row[], heads: Row[]): void {
  const lines = body.filter((row) => amountsIn(row).length);
  // A border must not cut a head, so heads weigh more than a word that runs over.
  const tokens = [...(lines.length ? lines : body), ...heads, ...heads, ...heads].flatMap((row) => row.tokens);
  for (let i = 0; i < columns.length; i++) {
    const column = columns[i]!;
    if (i <= 0) column.from = -Infinity;
    const next = columns[i + 1];
    if (!next) {
      column.to = Infinity;
      break;
    }
    // Where the values stand straight under an edge of their head, the border cannot lie behind it.
    const straight = (edge: 'x' | 'right', at: number) => lines.filter((row) => row.tokens.some((t) => Math.abs(t[edge] - at) < 0.3 * t.size)).length > lines.length * 0.5;
    const low = straight('right', column.right) ? column.right - 1 : (column.x + Math.min(column.right, next.x)) / 2;
    const high = Math.max(low + 1, straight('x', next.x) ? next.x + 1 : (Math.max(next.x, column.right) + next.right) / 2);
    const border = whitest(tokens, low, high, next);
    if (isOneColumn(column, next, lines, border)) {
      column.kind = column.kind === 'other' ? next.kind : column.kind;
      column.right = next.right;
      columns.splice(i + 1, 1);
      i--;
      continue;
    }
    column.to = border;
    next.from = border;
  }
}

/** "Employee / Position" that lost its slash looks like two heads, but the words below run on from one to the other. */
function isOneColumn(column: Column, next: Column, lines: Row[], border: number): boolean {
  if (![column, next].some((c) => c.kind === 'other') || ![column, next].every((c) => c.kind === 'other' || c.kind === 'description')) return false;
  let both = 0;
  let close = 0;
  for (const { tokens } of lines) {
    const left = tokens.findLast((t) => t.x >= column.from && (t.x + t.right) / 2 < border);
    const right = tokens.find((t) => (t.x + t.right) / 2 >= border);
    if (!left || !right) continue;
    both++;
    if (right.x - left.right < 0.6 * right.size) close++;
  }
  return both > 0 && close > both * 0.5;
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

export function cut(row: Row, columns: Column[]): Cut {
  const cells = new Map<Column, Token[]>();
  for (const token of row.tokens) {
    const middle = (token.x + token.right) / 2;
    const column = columns.find((c) => middle >= c.from && middle < c.to) ?? columns.at(-1)!;
    cells.set(column, [...(cells.get(column) ?? []), token]);
  }
  return { row, cells };
}

/**
 * Lets the multiplication decide which columns hold the quantity and the price, when the heads leave it open:
 * of "List", "Net" and "Week" it is the one that gives the amounts.
 */
export function settleNumbers(columns: Column[], cuts: Cut[]): void {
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

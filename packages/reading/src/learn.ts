import { contextOf, type Context } from './fields/context.js';
import { isSum, READERS } from './fields/hints.js';
import { roleOf } from './fields/roles.js';
import { plainWord, phraseOf, likeness } from './fields/words.js';
import { overlap, type Cell } from './layout/rows.js';
import { lengthOf, stanceOf, type PageTokens, type Token } from './layout/tokens.js';
import type { FieldHint, FieldName, LayoutHints, Reading, Word } from './types.js';
import { parseAmount } from './values/amount.js';
import { shapeOf } from './values/codes.js';

const FACTS = ['supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'currency'] as const;
const isFact = (name: FieldName): name is (typeof FACTS)[number] => (FACTS as readonly string[]).includes(name);

/**
 * Remembers what a person corrected on one invoice, for the next ones of the same supplier. An empty
 * correction says that the page does not have this field. Bank details are only ever remembered as a
 * place on the page, never as a value, so a changed account cannot hide behind an old one.
 */
export function learn(reading: Reading, corrected: Partial<Record<FieldName, string>>, before?: LayoutHints): LayoutHints {
  const hints: LayoutHints = before ? structuredClone(before) : { version: 1, anchors: [], fields: {}, avoid: {}, fixed: {} };
  const context = uprightContext(reading.words, reading.engine === 'ocr');
  const anchors = anchorsOf(context);
  // What stands in the same place twice belongs to the layout; the rest belonged to one invoice.
  const kept = hints.anchors.filter((a) => anchors.some((b) => b.text === a.text && Math.abs(a.x - b.x) < 0.06 && (a.y > 0.4 || Math.abs(a.y - b.y) < 0.06)));
  hints.anchors = kept.length >= 4 ? kept : anchors;

  for (const [key, value] of Object.entries(corrected) as [FieldName, string | undefined][]) {
    if (value === undefined) continue;
    const wanted = value.trim();
    const read = reading.fields[key];
    if (read?.value === wanted) continue;
    const wrong = read?.box ? hintAt(context, tokensIn(context, read.box), read.value) : null;
    const places = wanted ? occurrences(context, key, wanted).map((tokens) => hintAt(context, tokens, wanted)) : [];
    if (wrong && !places.some((p) => p.label === wrong.label && p.side === wrong.side)) remember(hints.avoid, key, wrong);
    if (wrong) forget(hints.fields, key, wrong);
    // A sum can also stand under "Total" in the list of goods, where that word means something else.
    const clear = isSum(key) ? places.filter((p) => p.side === 'right' && (roleOf(p.label) ?? key) === key) : places;
    const best = [...(clear.length ? clear : places)].sort((a, b) => Number(!!b.label) - Number(!!a.label)).slice(0, 3);
    for (const hint of best) {
      remember(hints.fields, key, hint);
      forget(hints.avoid, key, hint);
    }
    if (isFact(key)) {
      if (wanted && !places.length) hints.fixed[key] = wanted;
      else delete hints.fixed[key];
    }
  }
  return hints;
}

/** Rebuilds the rows of the pages from the words alone, turned the way they are read. */
function uprightContext(words: Word[], recognized: boolean): Context {
  // Long words are wide. Where they are tall the page lies on its side.
  const shapes = words.filter((w) => w.text.length >= 5).map(({ box }) => (box.w * 612) / (box.h * 792)).sort((a, b) => a - b);
  const sideways = (shapes[shapes.length >> 1] ?? 2) < 1;
  // Of the two ways left, the right one has labels of several words in their order.
  const worth = (context: Context) => context.labels.reduce((sum, label) => sum + label.phrase.split(' ').length ** 2, 0);
  const [one, other] = (sideways ? ([90, 270] as const) : ([0, 180] as const)).map((quarter) => contextOf(pagesOf(words, quarter), recognized, [])) as [Context, Context];
  return worth(other) > worth(one) ? other : one;
}

function pagesOf(words: Word[], quarter: 0 | 90 | 180 | 270): PageTokens[] {
  const pages = new Map<number, Word[]>();
  for (const word of words) pages.set(word.page, [...(pages.get(word.page) ?? []), word]);
  return [...pages].map(([page, own]) => {
    const placed = own.map((word) => {
      const { x, y, w, h } = word.box;
      const at = quarter === 0 ? [x, y, w, h] : quarter === 90 ? [1 - y - h, x, h, w] : quarter === 180 ? [1 - x - w, 1 - y - h, w, h] : [y, 1 - x - w, h, w];
      const [left, top, wide, tall] = at as [number, number, number, number];
      const stance = word.confidence === undefined ? { size: tall, base: top + tall * 0.78 } : (stanceOf(word.text, top, top + tall) ?? { size: tall, base: top + tall });
      return { word, left, wide, ...stance };
    });
    // The words do not say how wide the page is, but their letters do.
    const shapes = placed.filter((p) => p.word.text.length >= 4 && p.wide > 0).map((p) => (lengthOf(p.word.text) * p.size) / p.wide).sort((a, b) => a - b);
    const aspect = Math.min(3, Math.max(0.3, shapes[shapes.length >> 1] ?? 0.77));
    const height = 792;
    const width = height * aspect;
    const tokens = placed.map(({ word, left, wide, size, base }): Token => ({ text: word.text, page, x: left * width, right: (left + wide) * width, base: base * height, size: size * height, confidence: word.confidence ?? 1, box: word.box }));
    return { page, width, height, tokens };
  });
}

/** Labels and headings of the first page, which stay where they are from invoice to invoice. */
function anchorsOf(context: Context): LayoutHints['anchors'] {
  const page = context.pages[0];
  if (!page) return [];
  const anchors = page.rows.flatMap((row) =>
    row.cells
      .map((cell) => {
        const label = context.labelsOf.get(row)!.find((l) => l.cell === cell && l.from === 0);
        return { text: label ? phraseOf(cell.tokens.slice(0, label.to), context.recognized) : phraseOf(cell.tokens, context.recognized), known: !!label, x: round(cell.x / page.width), y: round(row.base / page.height) };
      })
      .filter((a) => /[a-z]{3}/.test(a.text) && !/\d/.test(a.text) && a.text.split(' ').length <= 5),
  );
  return anchors.sort((a, b) => Number(b.known) - Number(a.known)).slice(0, 40).map(({ text, x, y }) => ({ text, x, y }));
}

const round = (n: number) => Math.round(n * 1000) / 1000;

const loose = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Every place on the pages where a value stands, however it is written there. */
function occurrences(context: Context, name: FieldName, value: string): Token[][] {
  const places: Token[][] = [];
  for (const row of context.rows) {
    for (const cell of row.cells) {
      for (let from = 0; from < cell.tokens.length; from++) {
        const tokens = startsWith(cell.tokens.slice(from), name, value, context.recognized);
        if (!tokens) continue;
        places.push(tokens);
        from += tokens.length - 1;
      }
    }
  }
  return places;
}

function startsWith(tokens: Token[], name: FieldName, value: string, recognized: boolean): Token[] | null {
  if (isSum(name) || name === 'taxRate') {
    for (const count of [1, 2, 3]) {
      const part = tokens.slice(0, count);
      const amount = part.length === count ? parseAmount(part.map((t) => t.text.replace(/[%()]/g, name === 'taxRate' ? '' : '$&')).join(' ')) : null;
      if (amount && Math.abs(Math.abs(Number(amount.text)) - Math.abs(Number(value))) < 0.000001) return part;
    }
    return null;
  }
  if (name === 'currency') return null;
  const read = READERS[name](tokens);
  if (read && loose(read.value) === loose(value) && read.tokens[0] === tokens[0]) return read.tokens;
  for (let count = 1; count <= Math.min(8, tokens.length); count++) {
    const text = loose(tokens.slice(0, count).map((t) => t.text).join(''));
    if (text === loose(value) || (recognized && text.length > 7 && Math.abs(text.length - loose(value).length) < 3 && likeness(text, loose(value)) > 0.84)) return tokens.slice(0, count);
  }
  return null;
}

/** Words whose middle lies in a box of the page as displayed. */
function tokensIn(context: Context, box: { page: number; x: number; y: number; w: number; h: number }): Token[] {
  return context.rows.flatMap((row) => row.tokens).filter((t) => {
    const [x, y] = [t.box.x + t.box.w / 2, t.box.y + t.box.h / 2];
    return t.page === box.page && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
  });
}

/** Describes where a value stands: next to which words, and where on its page. */
function hintAt(context: Context, tokens: Token[], value: string): FieldHint {
  const first = tokens[0];
  const row = first && context.rows.find((r) => r.tokens.includes(first));
  const page = first && context.pages.find((p) => p.page === first.page);
  if (!first || !row || !page) return { label: '', side: 'none', x: 0, y: 0, page: 'any', shape: shapeOf(value), seen: 1 };
  const last = context.pages.at(-1)!.page;
  const place = { x: round(first.x / page.width), y: round(row.base / page.height), page: first.page === 1 ? ('first' as const) : first.page === last ? ('last' as const) : ('any' as const), shape: shapeOf(value), seen: 1 };
  const cell = row.cells.find((c) => c.tokens.includes(first))!;
  const inside = wording(context, cell.tokens.slice(0, cell.tokens.indexOf(first)));
  if (inside) return { label: inside, side: 'right', ...place };
  if (cell.tokens[0] === first) {
    const before = row.cells[cell.index - 1];
    const beside = before && first.x - before.right < 30 * first.size ? wording(context, before.tokens) : '';
    if (beside) return { label: beside, side: 'right', ...place };
    const over = cellOver(context, cell);
    const above = over ? wording(context, over.tokens) : '';
    if (above) return { label: above, side: 'below', ...place };
  }
  return { label: '', side: 'none', ...place };
}

/** The words of a label without what may belong to another value. Empty when they do not look like one. */
function wording(context: Context, tokens: Token[]): string {
  const from = tokens.findLastIndex((t) => /\d/.test(t.text)) + 1;
  const words = tokens.slice(from).filter((t) => plainWord(t.text, context.recognized));
  const phrase = phraseOf(words.slice(-5), context.recognized);
  return /[a-z]{2}|#/.test(phrase) ? phrase : '';
}

function cellOver(context: Context, cell: Cell): Cell | undefined {
  for (let i = cell.row.index - 1; i >= 0; i--) {
    const row = context.rows[i]!;
    if (row.page !== cell.page || cell.base - row.base > 3.4 * Math.max(cell.size, row.size)) return undefined;
    const over = row.cells.find((c) => overlap(c, cell) > 0.2);
    if (over) return over;
  }
  return undefined;
}

type Memory = Partial<Record<FieldName, FieldHint[]>>;
const alike = (a: FieldHint, b: FieldHint) => a.label === b.label && a.side === b.side && (!!a.label || (Math.abs(a.x - b.x) < 0.03 && Math.abs(a.y - b.y) < 0.03));

function remember(memory: Memory, name: FieldName, hint: FieldHint): void {
  const list = memory[name] ?? [];
  const old = list.find((h) => alike(h, hint));
  if (old) Object.assign(old, { ...hint, seen: old.seen + 1 });
  else list.push(hint);
  memory[name] = list.sort((a, b) => b.seen - a.seen).slice(0, 6);
}

function forget(memory: Memory, name: FieldName, hint: FieldHint): void {
  const left = (memory[name] ?? []).filter((h) => !alike(h, hint));
  if (left.length) memory[name] = left;
  else delete memory[name];
}

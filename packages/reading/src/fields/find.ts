import type { PageTokens, Token } from '../layout/tokens.js';
import type { FieldName, LayoutHints, ReadLine } from '../types.js';
import { moneyText, parseAmount } from '../values/amount.js';
import { readBank } from './bank.js';
import { candidatesFor, choose, doubt, readCode, readDate, readTaxId, round, type Candidate, type Values } from './candidates.js';
import { contextOf, type Context } from './context.js';
import { readCurrency } from './currency.js';
import { applyHints, familiarity, taughtRoles } from './hints.js';
import { readParties } from './parties.js';
import { readLooseGoods } from './loose.js';
import { readGoods, type Goods } from './table.js';
import { readTotals, type Totals } from './totals.js';
import { phraseOf } from './words.js';
import type { Row } from '../layout/rows.js';

export interface Findings {
  fields: Values;
  lines: ReadLine[];
  problems: string[];
  /** Numbers that do not fit together, so that a scan can be looked at again. */
  doubts: Token[];
}

export interface FindOptions {
  /** The words come from an image. */
  recognized: boolean;
  ourNames?: string[];
  hints?: LayoutHints;
}

/** Turns the words of a document into the fields and lines of an invoice. */
export function findFields(pages: PageTokens[], options: FindOptions): Findings {
  const context = contextOf(pages, options.recognized, options.ourNames ?? []);
  const { hints } = options;
  // Hints only count on pages that look like the ones they were learned from.
  const known = !!hints && familiarity(context, hints) >= 0.5;
  if (known) context.taught = taughtRoles(hints);
  const problems: string[] = [];
  let goods = readGoods(context);
  if (!goods.items.length) goods = readLooseGoods(context);
  const totals = readTotals(context, goods);
  const parties = readParties(context, goods.rows);

  const fields: Findings['fields'] = { ...parties.fields, ...readBank(context), ...totals.fields };
  const set = (name: FieldName, candidates: Candidate[]) => {
    const chosen = choose(candidates);
    if (chosen) fields[name] = chosen;
  };
  set('number', numbers(context, goods.rows));
  set('date', dates(context, goods.rows));
  set('dueDate', candidatesFor(context, 'dueDate', readDate, goods.rows));
  set('orderNumber', candidatesFor(context, 'orderNumber', readCode, goods.rows).filter((c) => c.value !== fields.number?.value || c.score > 0.9));
  set('supplierTaxId', candidatesFor(context, 'supplierTaxId', readTaxId, goods.rows).map((c) => (c.label && [...parties.buyers].includes(c.label.cell) ? { ...c, score: 0.2 } : c)));
  const currency = readCurrency(context);
  // Without an amount there is nothing to have a currency.
  if (currency && (currency.tokens.length || fields.total || goods.items.length)) fields.currency = currency;
  if (known) applyHints(context, hints, fields);

  if (context.recognized) {
    for (const name of ['number', 'orderNumber'] as const) {
      const field = fields[name];
      if (!field) continue;
      // "P0-98150" and "lNV-204" begin with PO and INV; nobody numbers anything P0.
      // A scan also shows the O twice, once as a zero.
      field.value = field.value.replace(/^P0O(?=[-\d])|^P0(?=-)/, 'PO').replace(/^[lL1|]NV(?=[-\d])/, 'INV');
      if (isAmbiguous(field.value) || /^P0O/.test(field.tokens[0]?.text ?? '')) doubt(field, 0.65);
      // A gap between digits is more often a pale scan than part of the number.
      if (/\d \d/.test(field.value)) doubt(field, 0.7);
    }
  }
  // The sum of everything else says something different, so the total or one of them was read wrong.
  if (context.recognized && totals.agrees === false && fields.total) doubt(fields.total, 0.75);
  settleDates(fields, problems);
  const credit = isCredit(context);
  if (credit && context.recognized) mendSigns(goods, totals);
  const lines = settleLines(goods, totals, problems);
  if (credit) makeNegative(fields, lines, problems);
  explainTotals(totals, problems);
  const doubts = [...goods.items.filter((i) => i.agrees === false).flatMap((i) => i.numbers), ...(totals.agrees === false ? totals.entries.flatMap((e) => e.tokens) : [])];
  return { fields, lines, problems, doubts };
}

/** Letters next to digits they look like, as in "P0O-1287" or "INV-O231". Usual beginnings such as PO0 are fine. */
const isAmbiguous = (code: string) => /0O|O0|\dO|O\d|[lI|]\d|\d[lI|]/.test(code.replace(/^(?:PO|SO|CO|WO|MO|TO|RO|DO|NO)(?=[\d-])/, ''));

/** Next to a label, or right under the title of the page. */
function numbers(context: Context, goods: Set<Row>): Candidate[] {
  const found = candidatesFor(context, 'number', readCode, goods);
  // "No. 10345" is weak on its own and good right under or beside the title.
  for (const candidate of found) {
    if (!candidate.label || candidate.label.strength > 0.7) continue;
    const near = context.labels.some((l) => (l.kind === 'title' || l.kind === 'creditTitle') && l.cell.page === candidate.label!.cell.page && Math.abs(l.cell.base - candidate.label!.cell.base) < 4 * l.cell.size && l.leads);
    candidate.score *= near ? 1.5 : 0.7;
  }
  for (const kind of ['title', 'creditTitle'] as const) {
    for (const candidate of candidatesFor(context, kind, readCode, goods)) {
      // "Invoice 10345" and "Invoice: 10345", but not a number that only stands below a heading.
      // and not the street number of an address beside the heading.
      const row = context.rows.find((r) => r.tokens.includes(candidate.tokens[0]!))!;
      const behind = row.tokens[row.tokens.indexOf(candidate.tokens.at(-1)!) + 1];
      const alone = !behind || behind.x - candidate.tokens.at(-1)!.right > 1.1 * behind.size || candidate.label!.colon;
      const marked = /^#/.test(candidate.tokens[0]!.text);
      const direct = candidate.side === 'right' && candidate.label!.leads && alone;
      found.push({ ...candidate, score: direct ? 0.88 : marked ? 0.84 : alone ? 0.5 : 0.2 });
    }
  }
  return found;
}

function dates(context: Context, goods: Set<Row>): Candidate[] {
  const found = candidatesFor(context, 'date', readDate, goods).filter((c) => !goods.has(c.label!.cell.row));
  if (found.some((c) => c.score > 0.5)) return found;
  // A letter carries its date without a label.
  for (const row of context.rows) {
    if (goods.has(row) || row.page > 1) continue;
    for (const cell of row.cells) {
      if (context.labelsOf.get(row)!.some((l) => l.cell === cell || l.cell.index === cell.index - 1)) continue;
      const date = readDate(cell.tokens);
      if (date && date.tokens.length === cell.tokens.length) found.push({ value: date.value, score: 0.72, tokens: date.tokens, label: null, side: 'none' });
    }
  }
  return found;
}

function settleDates(fields: Findings['fields'], problems: string[]): void {
  const { date, dueDate } = fields;
  if (!date || !dueDate) return;
  const days = (Date.parse(dueDate.value) - Date.parse(date.value)) / 86_400_000;
  if (days >= 0 && days <= 190) return;
  date.confidence = round(date.confidence * 0.7);
  dueDate.confidence = round(dueDate.confidence * 0.6);
  if (days < 0) problems.push('The due date is before the invoice date.');
}

const say = (units: number) => moneyText(units).replace(/\B(?=(\d{3})+\.)/g, ',');

/** The lines together against the subtotal. */
function settleLines(goods: Goods, totals: Totals, problems: string[]): ReadLine[] {
  const { items } = goods;
  const known = items.filter((i) => i.amount);
  const sum = known.reduce((total, i) => total + i.amount!.units, 0);
  const complete = items.length > 0 && known.length === items.length;
  const target = totals.goods;
  const fits = complete && target !== null && Math.abs(Math.abs(sum) - Math.abs(target)) <= 150;
  for (const { line, agrees, complete: whole } of items) {
    if (fits || (totals.agrees && target === null)) line.confidence = round(agrees === false ? Math.min(line.confidence, 0.6) : Math.max(line.confidence, 0.94 * Math.min(1, line.confidence + 0.15)));
    else if (target !== null) line.confidence = round(line.confidence * (agrees ? 0.9 : 0.75));
    if (!line.description || !whole) line.confidence = Math.min(line.confidence, 0.6);
  }
  if (target !== null && known.length && !fits) problems.push(`The lines add up to ${say(sum)}, but the subtotal says ${say(target)}.`);
  const wrong = items.filter((i) => i.agrees === false).length;
  if (wrong) problems.push(wrong === 1 ? 'On one line the quantity times the price is not the amount.' : `On ${wrong} lines the quantity times the price is not the amount.`);
  if (!items.length) problems.push('No lines were found.');
  return items.map((i) => i.line);
}

function explainTotals(totals: Totals, problems: string[]): void {
  if (!totals.fields.total) problems.push('No total was found.');
  else if (totals.agrees === false) problems.push('The amounts on this invoice do not add up to its total.');
}

/** A credit memo by its title or by the label of its number. */
function isCredit(context: Context): boolean {
  return context.rows.some((row) =>
    row.cells.some((cell) => {
      const phrase = phraseOf(cell.tokens, context.recognized);
      return /^(?:sales |customer |vendor |supplier )?(?:credit (?:memo|note|memorandum|invoice)|cr memo)$/.test(phrase) ? cell.size >= context.size : /^credit (?:memo |note )?(?:number|no|#|date)|^(?:credit total|total credit|balance credit|credit due)$/.test(phrase);
    }),
  );
}

/** The minus behind an amount is easily lost in a scan. The sum shows on which lines. */
function mendSigns({ items }: Goods, totals: Totals): void {
  const target = totals.goods ?? 0;
  const size = items.reduce((total, i) => total + Math.abs(i.amount?.units ?? 0), 0);
  if (target >= 0 || Math.abs(size + target) > 150) return;
  for (const { amount, line } of items) {
    if (!amount || amount.units <= 0) continue;
    amount.units = -amount.units;
    line.amount = `-${line.amount}`;
    if (line.quantity && !line.quantity.startsWith('-')) line.quantity = `-${line.quantity}`;
  }
}

/** Many credit memos print plain amounts. They come out negative, so they can never be paid by mistake. */
function makeNegative(fields: Findings['fields'], lines: ReadLine[], problems: string[]): void {
  const total = fields.total ? parseAmount(fields.total.value)!.units : 0;
  if (total < 0) return;
  const flip = (text: string) => (text.startsWith('-') || Number(text) === 0 ? text : `-${text}`);
  for (const name of ['subtotal', 'freight', 'tax', 'total'] as const) if (fields[name]) fields[name].value = flip(fields[name].value);
  for (const line of lines) {
    if (line.amount && !line.amount.startsWith('-')) {
      line.amount = flip(line.amount);
      if (line.quantity && !line.quantity.startsWith('-')) line.quantity = flip(line.quantity);
    }
  }
  problems.push('This is a credit memo, so its amounts are shown as negative.');
}

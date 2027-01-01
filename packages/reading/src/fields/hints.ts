import type { Cell } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import type { FieldHint, FieldName, LayoutHints } from '../types.js';
import { isRoutingNumber, parseEmail, parsePhone, shapeOf } from '../values/codes.js';
import { readCode, readDate, readTaxId, spotsOf, valueOf, type Candidate, type Reader, type Values } from './candidates.js';
import { sureness, type Context } from './context.js';
import type { Label } from './labels.js';
import type { Role } from './roles.js';
import { phraseOf } from './words.js';

export const SUMS = ['subtotal', 'freight', 'tax', 'total'] as const;
export type SumField = (typeof SUMS)[number];
export const isSum = (name: FieldName): name is SumField => (SUMS as readonly string[]).includes(name);

/** Takes as many words as the learned value had, if they look alike. */
const readText: Reader = (tokens) => {
  const words = tokens.filter((t) => !/^[:|]$/.test(t.text));
  const value = words.map((t) => t.text).join(' ').replace(/^[:#\s]+|[\s,;:]+$/g, '');
  return value.length > 1 ? { value, tokens: words, quality: 1 } : null;
};

const readWith =
  (parse: (text: string) => string | null): Reader =>
  (tokens) => {
    for (let from = 0; from < tokens.length; from++) {
      for (let count = Math.min(4, tokens.length - from); count > 0; count--) {
        const part = tokens.slice(from, from + count);
        const value = parse(part.map((t) => t.text).join(' '));
        if (value) return { value, tokens: part, quality: 1 };
      }
    }
    return null;
  };

const digits = (fits: (value: string) => boolean) =>
  readWith((text) => {
    const value = text.replace(/[\s-]/g, '');
    return /^\d+$/.test(value) && fits(value) ? value : null;
  });

export const READERS: Record<Exclude<FieldName, SumField | 'currency' | 'taxRate'>, Reader> = {
  number: readCode,
  orderNumber: readCode,
  date: readDate,
  dueDate: readDate,
  supplierTaxId: readTaxId,
  supplierPhone: readWith(parsePhone),
  supplierEmail: readWith(parseEmail),
  supplierName: readText,
  billTo: readText,
  routingNumber: digits(isRoutingNumber),
  accountNumber: digits((value) => value.length >= 4 && value.length <= 17),
};

/** How well a page fits the layout that was learned, from 0 to 1. */
export function familiarity(context: Context, { anchors }: LayoutHints): number {
  if (!anchors.length) return 0;
  const first = context.pages[0];
  if (!first) return 0;
  const cells = first.rows.flatMap((row) => row.cells.map((cell) => ({ phrase: phraseOf(cell.tokens, context.recognized), x: cell.x / first.width, y: cell.base / first.height })));
  const met = anchors.filter((a) => cells.some((c) => (c.phrase === a.text || c.phrase.startsWith(`${a.text} `)) && Math.abs(c.x - a.x) < 0.06 && (a.y > 0.4 || Math.abs(c.y - a.y) < 0.06)));
  return met.length / anchors.length;
}

/** Wordings of sums that people explained, for the reading of the totals. */
export function taughtRoles({ fields, avoid }: LayoutHints): Map<string, Role> {
  const roles = new Map<string, Role>();
  for (const name of SUMS) for (const hint of avoid[name] ?? []) if (hint.label) roles.set(hint.label, 'ignore');
  for (const name of SUMS) for (const hint of fields[name] ?? []) if (hint.label) roles.set(hint.label, name);
  return roles;
}

/** Every place where some words stand, as if they were a label. */
function placesOf(context: Context, phrase: string): Label[] {
  const count = phrase.split(' ').length;
  const places: Label[] = [];
  for (const row of context.rows) {
    for (const cell of row.cells) {
      for (let from = 0; from < cell.tokens.length; from++) {
        for (let to = from + 1; to <= Math.min(cell.tokens.length, from + count); to++) {
          if (phraseOf(cell.tokens.slice(from, to), context.recognized) !== phrase) continue;
          const [first, last] = [cell.tokens[from]!, cell.tokens[to - 1]!];
          places.push({ kind: 'other', strength: 1, phrase, cell, from, to, leads: true, colon: false, x: first.x, right: last.right });
        }
      }
    }
  }
  return places;
}

function candidatesOf(context: Context, name: keyof typeof READERS, hint: FieldHint): Candidate[] {
  const read = READERS[name];
  const found: Candidate[] = [];
  const offer = (tokens: Token[], score: number, label: Label | null) => {
    const value = read(tokens);
    if (!value) return;
    const alike = name === 'supplierName' || name === 'billTo' || shapeOf(value.value) === hint.shape ? 1 : similarShape(value.value, hint.shape) ? 0.94 : 0.7;
    found.push({ value: value.value, tokens: value.tokens, label, side: hint.side, score: Math.min(0.98, score + 0.01 * Math.min(3, hint.seen)) * alike * value.quality });
  };
  if (hint.label) {
    for (const label of placesOf(context, hint.label)) for (const spot of spotsOf(context, label)) if (spot.side === hint.side) offer(spot.tokens, 0.95, label);
    if (found.length) return found;
  }
  // Without its label only the place is left, which holds for the top of the first page.
  const page = hint.page === 'last' ? context.pages.at(-1) : context.pages[0];
  if (!page || (hint.label && hint.y > 0.4)) return found;
  const near = (cell: Cell) => {
    const start = cell.tokens.findIndex((t) => Math.abs(t.x / page.width - hint.x) < 0.025);
    return start >= 0 && Math.abs(cell.base / page.height - hint.y) < 0.014 ? cell.tokens.slice(start) : null;
  };
  for (const row of page.rows) for (const cell of row.cells) {
    const tokens = near(cell);
    if (tokens) offer(tokens, hint.label ? 0.8 : 0.88, null);
  }
  return found;
}

/** Same letters in front and about as many digits: PSI-9981 after PSI-10442. */
const similarShape = (value: string, shape: string) => shapeOf(value).replace(/9+/g, '9') === shape.replace(/9+/g, '9');

/** Puts what people corrected on earlier invoices of this supplier to use. */
export function applyHints(context: Context, hints: LayoutHints, fields: Values): void {
  for (const key of Object.keys(READERS) as (keyof typeof READERS)[]) {
    const own = fields[key];
    const best = (hints.fields[key] ?? []).flatMap((hint) => candidatesOf(context, key, hint)).sort((a, b) => b.score - a.score)[0];
    const wrongPlace = own && own.tokens.length > 0 && (hints.avoid[key] ?? []).some((hint) => standsAt(context, own.tokens, hint));
    if (best) {
      const agreed = own?.value === best.value;
      // A strong finding that contradicts the memory of the layout means that the layout changed.
      const doubt = !agreed && own && own.confidence > 0.9 && !wrongPlace ? 0.8 : 1;
      if (agreed) own.confidence = Math.max(own.confidence, Math.round(0.97 * sureness(best.tokens) * 100) / 100);
      else fields[key] = valueOf(best.value, best.score * doubt, best.tokens);
    } else if (wrongPlace) own.confidence = Math.min(own.confidence, 0.5);
  }
  for (const key of ['supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'currency'] as const) {
    const fact = hints.fixed[key];
    if (!fact) continue;
    const own = fields[key];
    if (own?.value === fact) own.confidence = Math.max(own.confidence, 0.95);
    else fields[key] = { value: fact, confidence: 0.88, tokens: [] };
  }
}

/** Whether words stand where a person once said that the value does not. */
function standsAt(context: Context, tokens: Token[], hint: FieldHint): boolean {
  const first = tokens[0]!;
  const page = context.pages.find((p) => p.page === first.page)!;
  if (hint.label) return placesOf(context, hint.label).some((label) => spotsOf(context, label).some((spot) => spot.tokens.includes(first)));
  return Math.abs(first.x / page.width - hint.x) < 0.025 && Math.abs(first.base / page.height - hint.y) < 0.014;
}

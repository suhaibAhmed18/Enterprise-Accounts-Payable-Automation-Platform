import type { Cell, Row } from '../layout/rows.js';
import { unite, type Token } from '../layout/tokens.js';
import type { FieldHint, FieldName, Found } from '../types.js';
import { dateAtStart } from '../values/date.js';
import { isPhoneLike, looksLikeCode, parseTaxId } from '../values/codes.js';
import { sureness, type Context } from './context.js';
import type { Kind, Label } from './labels.js';

/** A field with the words it was read from. */
export interface Value extends Found {
  tokens: Token[];
  /** How sure it may become at the most, when something speaks against it that a closer look at the same words cannot settle. */
  most?: number;
}

/** Something speaks against this value, so a person looks at it, however clearly it can be read. */
export function doubt(field: Value, most: number): void {
  field.most = Math.min(field.most ?? 1, most);
  field.confidence = Math.min(field.confidence, field.most);
}

export type Values = Partial<Record<FieldName, Value>>;

/** The confidence is how sure the finding is; how well the words could be read comes on top of it. */
export function valueOf(value: string, confidence: number, tokens: Token[], sure = sureness(tokens)): Value {
  const box = unite(tokens.map((t) => t.box));
  return { value, confidence: round(confidence * sure), ...(box ? { box } : {}), tokens };
}

/** One possible value for a field. */
export interface Candidate {
  value: string;
  score: number;
  tokens: Token[];
  label: Label | null;
  side: FieldHint['side'];
}

/** Takes a value of one kind from the start of some words. */
export type Reader = (tokens: Token[]) => { value: string; tokens: Token[]; quality: number } | null;

const isMark = (token: Token) => /^[#:.\-\u2013|]+$/.test(token.text);

export const readDate: Reader = (tokens) => {
  const start = tokens.findIndex((t) => !isMark(t));
  if (start < 0) return null;
  const found = dateAtStart(tokens.slice(start).map((t) => t.text));
  return found && { value: found.value, tokens: tokens.slice(start, start + found.count), quality: found.sure ? 1 : 0.6 };
};

export const readCode: Reader = (tokens) => {
  const start = tokens.findIndex((t) => !isMark(t));
  if (start < 0) return null;
  const used: { token: Token; text: string }[] = [];
  let quality = 1;
  for (const token of tokens.slice(start)) {
    const before = used.at(-1)?.token;
    if (before && (token.x - before.right > token.size * 0.8 || used.length === 3)) break;
    let text = token.text.replace(/[,;:.*]+$/, '');
    if (/^\$\d{5,}(?:\.\d{3,})?$/.test(text)) {
      // Scans turn the S of "S2556662" into a dollar sign.
      text = `S${text.slice(1)}`;
      quality = 0.5;
    }
    // "INV 10442": letters belong to the number only in front of it.
    if (looksLikeCode(text) || (!used.length && /^[A-Z]{1,4}-?$/.test(text))) used.push({ token, text });
    else break;
  }
  if (!used.some(({ text }) => /\d/.test(text))) return null;
  const words = used.map(({ text }) => text);
  const value = words.join(' ').replace(/^#\s*/, '');
  if (dateAtStart(words) || dateAtStart(tokens.slice(start).map((t) => t.text))) return null;
  return { value, tokens: used.map(({ token }) => token), quality: quality * (used.length === 1 ? 1 : 0.8) * (value.length < 3 ? 0.7 : 1) };
};

export const readTaxId: Reader = (tokens) => {
  for (const count of [1, 2, 3]) {
    const part = tokens.filter((t) => !isMark(t)).slice(0, count);
    const value = parseTaxId(part.map((t) => t.text).join(''));
    if (value) return { value, tokens: part, quality: 1 };
  }
  return null;
};

export interface Spot {
  side: 'right' | 'below';
  tokens: Token[];
  factor: number;
}

const startsWithLabel = (context: Context, cell: Cell) => context.labelsOf.get(cell.row)!.some((l) => l.cell === cell && l.from === 0);

/** Places where the value of a label can stand: behind it, in the next cell, or under it. */
export function spotsOf(context: Context, label: Label): Spot[] {
  const spots: Spot[] = [];
  const { cell } = label;
  const own = context.labelsOf.get(cell.row)!;
  const nextLabel = own.find((l) => l.cell === cell && l.from >= label.to);
  const inline = cell.tokens.slice(label.to, nextLabel?.from);
  if (inline.length) spots.push({ side: 'right', tokens: inline, factor: 1 });
  if (!label.leads) return spots;

  const next = cell.row.cells[cell.index + 1];
  if (!inline.length && !nextLabel && next && !startsWithLabel(context, next) && next.x - label.right < 30 * label.cell.size) {
    spots.push({ side: 'right', tokens: next.tokens, factor: 1 - Math.min(0.15, (next.x - label.right) / (200 * label.cell.size)) });
  }
  if (!inline.length) {
    const under = cellBelow(context, label);
    if (under) spots.push({ side: 'below', tokens: under, factor: 0.96 });
  }
  return spots;
}

/** The words under a label, up to the middle between it and its neighbors. */
export function cellBelow(context: Context, label: Label): Token[] | null {
  const { row, index } = label.cell;
  const before = row.cells[index - 1];
  const after = row.cells[index + 1];
  const width = label.right - label.x;
  const reach = Math.max(6 * label.cell.size, width * 0.6);
  const left = Math.max(label.x - reach, before ? (before.right + label.x) / 2 : -Infinity);
  const right = Math.min(label.right + reach * 1.6, after ? Math.max((label.right + after.x) / 2, after.x - 2 * label.cell.size) : Infinity);
  for (let i = row.index + 1; i < context.rows.length; i++) {
    const other = context.rows[i]!;
    if (other.page !== row.page || other.base - row.base > 3.4 * Math.max(label.cell.size, other.size)) return null;
    const inside = other.cells.filter((cell) => {
      const middle = (cell.x + cell.right) / 2;
      const touches = Math.min(cell.right, label.right) - Math.max(cell.x, label.x) > 0;
      return touches || (middle >= left && middle <= right && Math.min(Math.abs(cell.x - label.x), Math.abs(cell.right - label.right)) < reach);
    });
    if (!inside.length) continue;
    const nearest = inside.sort((a, b) => distance(a, label) - distance(b, label))[0]!;
    return startsWithLabel(context, nearest) ? null : nearest.tokens;
  }
  return null;
}

const distance = (cell: Cell, label: Label) => Math.min(Math.abs(cell.x - label.x), Math.abs(cell.right - label.right), Math.abs((cell.x + cell.right - label.x - label.right) / 2));

/** Buyers put words into their order numbers: "4457 SHOP". They belong to it when they fill the place to its end. */
function withWords(all: Token[], code: NonNullable<ReturnType<Reader>>): typeof code {
  const rest = all.slice(all.indexOf(code.tokens.at(-1)!) + 1);
  if (!rest.length || rest.length > 2 || code.tokens[0] !== all[0] || !rest.every((t) => /^[A-Z]{2,12}$/.test(t.text))) return code;
  return { value: `${code.value} ${rest.map((t) => t.text).join(' ')}`, tokens: [...code.tokens, ...rest], quality: code.quality * 0.95 };
}

/** Every value that stands next to a label of this kind. */
export function candidatesFor(context: Context, kind: Kind, read: Reader, skip: Set<Row>): Candidate[] {
  const found: Candidate[] = [];
  for (const label of context.labels) {
    if (label.kind !== kind) continue;
    for (const spot of spotsOf(context, label)) {
      const first = spot.tokens[0]!;
      // Right behind "Invoice number" even 100-234-5678 is no phone number, and 19239.19 no amount.
      const code = read === readCode && label.strength > 0.95 && (isPhoneLike(first.text) || /^\d{3,}\.\d{2}$/.test(first.text));
      let value = read(spot.tokens) ?? (code ? { value: first.text, tokens: [first], quality: 0.88 } : null);
      if (value && kind === 'orderNumber') value = withWords(spot.tokens, value);
      if (!value) continue;
      let score = label.strength * spot.factor * value.quality;
      if (spot.side === 'below' && ownedByAnother(context, label, value.tokens[0]!)) score *= 0.35;
      // Inside the list of goods a date or a number belongs to one line.
      if (skip.has(label.cell.row)) score *= 0.6;
      if (!label.leads) score *= 0.85;
      found.push({ value: value.value, score, tokens: value.tokens, label, side: spot.side });
    }
  }
  return found;
}

/** True when the value already has a label of its own to its left. */
function ownedByAnother(context: Context, label: Label, token: Token): boolean {
  const row = context.rows.find((r) => r.tokens.includes(token))!;
  const own = context.labelsOf.get(row)!.filter((l) => l.right <= token.x + 1).at(-1);
  if (!own || own.cell === label.cell || ['phone', 'fax', 'email'].includes(own.kind)) return false;
  const cell = row.cells.find((c) => c.tokens.includes(token))!;
  return own.cell === cell || (own.cell.index === cell.index - 1 && own.to === own.cell.tokens.length);
}

/** Picks the best value and says how sure it is, which also depends on what else was possible. */
export function choose(candidates: Candidate[]): Value | undefined {
  const groups = new Map<string, Candidate[]>();
  for (const candidate of candidates) groups.set(candidate.value, [...(groups.get(candidate.value) ?? []), candidate]);
  const ranked = [...groups.values()]
    .map((group) => {
      const best = group.reduce((a, b) => (b.score > a.score ? b : a));
      const places = new Set(group.map((c) => c.tokens[0]!)).size;
      return { best, score: Math.min(0.99, best.score + 0.03 * Math.min(2, places - 1)) };
    })
    .sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  if (!first) return undefined;
  const rival = second ? second.score / first.score : 0;
  const doubt = rival > 0.93 ? 0.6 : rival > 0.84 ? 0.8 : 1;
  return valueOf(first.best.value, first.score * doubt, first.best.tokens);
}

export const round = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;

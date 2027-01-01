import { overlap, type Cell, type Row } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import type { FieldName } from '../types.js';
import { moneyText, parseAmount, type Amount } from '../values/amount.js';
import { valueOf, type Values } from './candidates.js';
import { sureness, type Context } from './context.js';
import { roleOf, totalStrength, type Role } from './roles.js';
import type { Goods } from './table.js';
import { phraseOf } from './words.js';

/** An amount with the words that explain it. */
export interface Entry {
  role: Role | null;
  phrase: string;
  amount: Amount;
  units: number;
  tokens: Token[];
  row: Row;
  /** A percentage in the same words, as in "Tax 8.25%". */
  rate: { text: string; tokens: Token[] } | null;
  /** A person once pointed at this wording. */
  learned: boolean;
}

export interface Totals {
  fields: Values;
  /** Null when there was nothing to compare. */
  agrees: boolean | null;
  /** The subtotal that the lines should add up to, in units. */
  goods: number | null;
  entries: Entry[];
}

const NEAR = 150; // a cent and a half, for sums of rounded amounts

const isMoney = (amount: Amount | null): amount is Amount => amount !== null && (amount.decimals === 2 || (amount.money && amount.decimals === 0));

/** Amounts in a row, where "$ 1,234.50" in two words is one amount. */
function moneyIn(row: Row): { tokens: Token[]; amount: Amount }[] {
  const found: { tokens: Token[]; amount: Amount }[] = [];
  const { tokens } = row;
  for (let i = 0; i < tokens.length; i++) {
    for (const count of [3, 2, 1]) {
      const part = tokens.slice(i, i + count);
      if (part.length < count) continue;
      if (count > 1 && (!/^[$(\-\u2013S]+$|^(?:usd|us\$|-?\$)$/i.test(part[0]!.text) && !/^(?:cr|-|usd|\))$/i.test(part.at(-1)!.text))) continue;
      if (/%/.test(tokens[i + count]?.text[0] ?? '')) continue;
      const amount = parseAmount(part.map((t) => t.text).join(' '));
      if (!isMoney(amount)) continue;
      found.push({ tokens: part, amount });
      i += count - 1;
      break;
    }
  }
  return found;
}

const rateIn = (tokens: Token[]): Entry['rate'] => {
  for (let i = 0; i < tokens.length; i++) {
    const text = tokens[i]!.text + (tokens[i + 1]?.text === '%' || tokens[i + 1]?.text === '%)' ? '%' : '');
    const m = /(\d{1,2}(?:\.\d{1,5})?|\.\d{1,5}) ?%/.exec(text);
    if (m) return { text: String(Number(m[1])), tokens: [tokens[i]!] };
  }
  return null;
};

function entriesOf(context: Context, skip: Set<Row>): Entry[] {
  const entries: Entry[] = [];
  const { recognized } = context;
  context.rows.forEach((row, index) => {
    if (skip.has(row)) return;
    const money = moneyIn(row);
    let start = 0;
    money.forEach((found, k) => {
      const at = row.tokens.indexOf(found.tokens[0]!);
      // Numbers in between, such as a rate in a row of boxes, explain nothing.
      const between = row.tokens.slice(start, at).filter((t) => !/^[$:]$/.test(t.text));
      const words = between.some((t) => /[a-z]/i.test(t.text)) ? between.filter((t) => !isMoney(parseAmount(t.text))) : [];
      const following = money[k + 1];
      const beside = following && row.tokens.indexOf(following.tokens[0]!) === at + found.tokens.length;
      // "Tax 8.25% 1,234.00 101.81": the last amount is the tax.
      let explained = explain(context, row, words, found.tokens[0]!);
      if (beside && explained) return;
      start = at + found.tokens.length;
      const first = row.cells.find((c) => c.tokens.includes(found.tokens[0]!))!.tokens[0] === found.tokens[0];
      if (!explained && (first || !words.length)) explained = above(context, index, found.tokens);
      const tokens = explained?.tokens ?? words;
      entries.push({
        role: explained?.role ?? null,
        phrase: phraseOf(tokens, recognized),
        learned: context.taught.has(phraseOf(tokens, recognized)),
        amount: found.amount,
        units: found.amount.units,
        tokens: found.tokens,
        row,
        rate: rateIn(tokens),
      });
    });
  });
  return entries;
}

/** Finds the words that name an amount: the nearest cells to its left that make sense together. */
function explain(context: Context, row: Row, words: Token[], amount: Token): { role: Role; tokens: Token[] } | null {
  const cells = new Map<Cell, Token[]>();
  for (const word of words) {
    const cell = row.cells.find((c) => c.tokens.includes(word))!;
    cells.set(cell, [...(cells.get(cell) ?? []), word]);
  }
  const parts = [...cells.values()];
  for (let from = parts.length - 1; from >= 0; from--) {
    // A label can be cut in two by a small gap, but what stands far to its left is another text.
    const gap = parts[from + 1] && parts[from + 1]![0]!.x - parts[from]!.at(-1)!.right;
    if (gap && gap > 2.5 * amount.size) break;
    const tokens = parts.slice(from).flat();
    const role = roleOf(phraseOf(tokens, context.recognized), context.taught);
    if (role) return { role, tokens };
  }
  // The label can be the end of a longer text in the same cell: "Thank you! Total: 120.00".
  const near = parts.at(-1) ?? [];
  for (let from = 1; from < near.length; from++) {
    const tokens = near.slice(from);
    if (!/[:.!|]$/.test(near[from - 1]!.text) && amount.x - near.at(-1)!.right > 3 * amount.size) continue;
    const role = roleOf(phraseOf(tokens, context.recognized), context.taught);
    if (role) return { role, tokens };
  }
  return null;
}

/** The label over an amount, as in boxes and grids. */
function above(context: Context, index: number, amount: Token[]): { role: Role; tokens: Token[] } | null {
  const row = context.rows[index]!;
  const place = { x: amount[0]!.x, right: amount.at(-1)!.right };
  for (let i = index - 1; i >= 0; i--) {
    const other = context.rows[i]!;
    if (other.page !== row.page || row.base - other.base > 3.2 * Math.max(row.size * 0.7, other.size)) return null;
    const cell = other.cells.find((c) => overlap(c, place) > 0.3 || (Math.abs(c.right - place.right) < 2 * c.size && overlap(c, place) > 0));
    if (!cell) continue;
    const role = roleOf(phraseOf(cell.tokens, context.recognized), context.taught);
    return role ? { role, tokens: cell.tokens } : null;
  }
  return null;
}

const sum = (list: { units: number }[]) => list.reduce((total, item) => total + item.units, 0);

/** Keeps one of several prints of the same amount under the same name. */
function distinct(entries: Entry[]): Entry[] {
  return entries.filter((entry, i) => !entries.some((other, j) => j < i && other.units === entry.units && (other.phrase === entry.phrase || other.row.page !== entry.row.page)));
}

interface Solution {
  subtotal: Entry | null;
  base: number;
  total: Entry;
  parts: Entry[];
  left: Entry[];
  extra: Entry | null;
  worth: number;
}

/** Finds the amounts that fit together as subtotal, less discount, plus the rest, equals total. */
function solve(entries: Entry[], goods: number | null): Solution | null {
  const sign = entries.some((e) => e.role === 'total' || e.role === 'due') && entries.filter((e) => e.role === 'total' || e.role === 'due').every((e) => e.units < 0) ? -1 : 1;
  const value = (e: Entry) => (e.role === 'discount' ? -Math.abs(e.units) : e.role === 'freight' || e.role === 'fee' || e.role === 'tax' ? sign * e.units : sign * e.units);
  const totals = entries.filter((e) => e.role === 'total' || e.role === 'due');
  const subtotals = distinct(entries.filter((e) => e.role === 'subtotal'));
  const all = distinct(entries.filter((e) => e.role && ['discount', 'freight', 'fee', 'tax'].includes(e.role)));
  const parts = all.slice(-9);
  const unknown = entries.filter((e) => (e.role === null || e.role === 'subtotal') && e.units !== 0);
  const paid = distinct(entries.filter((e) => e.role === 'paid'));
  let best: Solution | null = null;

  const bases: { entry: Entry | null; units: number; worth: number }[] = subtotals.map((entry) => ({ entry, units: sign * entry.units, worth: 2 + (goods !== null && Math.abs(entry.units - goods) <= NEAR ? 1.5 : 0) }));
  if (goods !== null) {
    const last = Math.max(...totals.map((t) => t.row.index));
    // Whatever it is called, even "Service charges": the amount the lines add up to is their sum.
    for (const entry of entries) if (!['total', 'due', 'tax', 'paid', 'previous', 'page'].includes(entry.role ?? '') && Math.abs(entry.units - goods) <= NEAR && !subtotals.length && entry.row.index < last) bases.push({ entry: { ...entry, role: 'subtotal' }, units: sign * goods, worth: 2.5 });
    bases.push({ entry: null, units: sign * goods, worth: 1.4 });
  }
  // Where everything is taxed, "Taxable amount" can be the only sum in front of the tax.
  if (!subtotals.length) for (const entry of entries) if (entry.role === 'ignore' && /^taxable/.test(entry.phrase)) bases.push({ entry, units: sign * entry.units, worth: 1.5 });
  // Some call the sum of the lines "Total charges" and add the tax to it.
  for (const entry of distinct(totals)) bases.push({ entry, units: sign * entry.units, worth: 1 + (goods !== null && Math.abs(entry.units - goods) <= NEAR ? 1 : 0) });
  for (const base of bases) {
    for (const total of totals) {
      const target = sign * total.units;
      const second = base.entry?.role === 'total' || base.entry?.role === 'due';
      // A total is a base only for a larger one further down.
      if (second && (base.entry === total || base.entry!.row.index > total.row.index || Math.abs(target) <= Math.abs(base.units))) continue;
      const fromHere = parts.filter((p) => p !== base.entry);
      for (let mask = 0; mask < 1 << fromHere.length; mask++) {
        const used = fromHere.filter((_, i) => mask & (1 << i));
        const left = fromHere.filter((_, i) => !(mask & (1 << i)));
        const reached = base.units + used.reduce((s, p) => s + value(p), 0);
        const missing = target - reached;
        let extra: Entry | null = null;
        let worth = base.worth - left.filter((p) => p.units !== 0).length * 1.2 + used.length * 0.01;
        if (Math.abs(missing) > NEAR) {
          const between = unknown.filter((e) => e.row.index > (base.entry?.row.index ?? -1) && e.row.index < total.row.index && e !== base.entry);
          extra = between.find((e) => Math.abs(sign * e.units - missing) <= 1) ?? (between.length > 1 && Math.abs(sign * sum(between) - missing) <= 1 ? between[0]! : null);
          if (!extra) continue;
          worth -= 0.8;
        }
        if (second && !used.some((p) => p.units !== 0) && !extra) continue;
        worth += total.learned ? 1.5 : total.role === 'total' ? 0.5 * totalStrength(total.phrase) : 0.3 - (paid.some((p) => p.units !== 0) ? 0.6 : 0);
        worth += total.row.index / 1e6;
        if (!best || worth > best.worth) best = { subtotal: base.entry, base: base.units, total, parts: used, left, extra, worth };
      }
    }
  }
  return best;
}

export function readTotals(context: Context, goods: Goods): Totals {
  const entries = entriesOf(context, goods.rows);
  const amounts = goods.items.map((item) => item.amount);
  const lines = amounts.length && amounts.every((a) => a !== null) ? amounts.reduce((total, a) => total + a!.units, 0) : null;
  const solution = solve(entries, lines) ?? (lines === null ? solve(entries, null) : null);
  const fields: Totals['fields'] = {};
  const put = (name: FieldName, list: Entry[], units: number, confidence: number) => {
    const tokens = list.flatMap((e) => e.tokens);
    const sure = sureness(tokens);
    // When independent amounts confirm each other, a doubtful letter shape matters less.
    const weight = confidence >= 0.95 ? Math.max(sure, 0.93) : sure;
    const odd = list.some((e) => e.amount.repaired) && confidence < 0.95 ? 0.7 : 1;
    fields[name] = valueOf(moneyText(units), confidence * odd, tokens, weight);
  };
  const named = (role: Role) => entries.filter((e) => e.role === role);

  if (solution) {
    const { subtotal, total, parts, extra, left } = solution;
    const checks = (subtotal ? 1 : 0) + parts.length + (lines !== null && Math.abs(Math.abs(solution.base) - Math.abs(lines)) <= NEAR ? 1 : 0);
    const clean = left.every((e) => e.units === 0);
    const level = (checks >= 2 ? 0.98 : 0.95) * (extra ? 0.95 : 1) * (clean ? 1 : 0.86);
    const same = entries.filter((e) => (e.role === 'total' || e.role === 'due') && e.units === total.units);
    put('total', [same.reduce((a, b) => (sureness(b.tokens) > sureness(a.tokens) ? b : a), total)], total.units, level);
    // "Total fees" beside "Total costs" is the sum of one part only.
    if (subtotal) put('subtotal', [subtotal], subtotal.units, extra?.role === 'subtotal' ? 0.6 : level);
    for (const role of ['freight', 'tax'] as const) {
      const used = parts.filter((e) => e.role === role);
      const zero = left.filter((e) => e.role === role && e.units === 0);
      // An amount without a clear name also counted. In a scan that may well be a second tax with a misread name.
      const open = context.recognized && extra !== null && extra.role === null;
      if (used.length) put(role, used, sum(used), (open ? 0.75 : 1) * (used.length > 1 ? level * 0.97 : level));
      else if (zero.length) put(role, [zero[0]!], 0, 0.92);
      else if (named(role).length) put(role, named(role).slice(-1), named(role).at(-1)!.units, 0.55);
    }
  } else {
    const contradicted = lines !== null || named('subtotal').length > 0;
    const totals = [...named('total'), ...named('due')].sort((a, b) => strengthOf(b) - strengthOf(a));
    const first = totals[0];
    if (first) {
      const rivals = totals.filter((e) => e.units !== first.units && strengthOf(e) > strengthOf(first) * 0.9);
      const repeated = totals.filter((e) => e.units === first.units).length > 1;
      const level = (contradicted ? 0.6 : 0.87) * (rivals.length ? 0.75 : 1) + (repeated ? 0.06 : 0);
      put('total', [first], first.units, level);
    }
    const subtotal = named('subtotal').at(-1);
    if (subtotal) put('subtotal', [subtotal], subtotal.units, lines !== null && Math.abs(subtotal.units - lines) <= NEAR ? 0.95 : lines === null && !first ? 0.8 : 0.6);
    for (const role of ['freight', 'tax'] as const) {
      const used = distinct(named(role));
      if (used.length) put(role, used, sum(used), used.length === 1 ? 0.72 : 0.5);
    }
  }
  readRate(context, entries, solution, fields);
  return { fields, agrees: solution ? true : entries.some((e) => e.role === 'total' || e.role === 'due') && (lines !== null || named('subtotal').length) ? false : null, goods: (solution ? solution.subtotal : named('subtotal').at(-1))?.units ?? null, entries };
}

const strengthOf = (e: Entry) => (e.learned ? 1.2 : e.role === 'total' ? totalStrength(e.phrase) : 0.9) + e.row.index / 1e6;

/** The printed tax rate, checked against the tax where that is possible. */
function readRate(context: Context, entries: Entry[], solution: Solution | null, fields: Totals['fields']): void {
  const taxes = solution ? solution.parts.filter((e) => e.role === 'tax') : distinct(entries.filter((e) => e.role === 'tax'));
  let rates = taxes.map((e) => e.rate).filter((r) => r !== null);
  if (rates.length !== taxes.length) rates = [];
  if (!rates.length) {
    // "Tax rate: 8.25%" in a place of its own.
    for (const row of context.rows) {
      for (let i = 0; i < row.tokens.length; i++) {
        const phrase = phraseOf(row.tokens.slice(Math.max(0, i - 3), i), context.recognized);
        const rate = /(?:^| )(?:sales )?tax(?: rate)?(?: %)?$/.test(phrase) ? rateIn(row.tokens.slice(i, i + 2)) : null;
        if (rate && !rates.length) rates = [rate];
      }
    }
  }
  if (!rates.length) return;
  const value = Number(rates.reduce((total, r) => total + Number(r.text), 0).toFixed(5));
  const tax = taxes.reduce((total, e) => total + Math.abs(e.units), 0);
  const of = (role: Role) => Math.abs(sum(solution?.parts.filter((e) => e.role === role) ?? []));
  const base = solution ? Math.abs(solution.base) : 0;
  const open = context.recognized && solution?.extra?.role === null;
  const fits = !open && [base, base - of('discount'), base - of('discount') + of('freight'), base + of('freight'), base - of('discount') + of('freight') + of('fee'), base - of('discount') + of('fee')].some((b) => b > 0 && Math.abs((b * value) / 100 - tax) <= 200);
  const tokens = rates.flatMap((r) => r.tokens);
  const sure = sureness(tokens);
  fields.taxRate = valueOf(String(value), fits ? 0.97 : open ? 0.7 : 0.84, tokens, fits ? Math.max(0.93, sure) : sure);
}

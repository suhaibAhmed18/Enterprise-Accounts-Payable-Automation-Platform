import type { FieldName, Found } from '../types.js';
import { unite, type Token } from '../layout/tokens.js';
import { isRoutingNumber } from '../values/codes.js';
import { round, spotsOf } from './candidates.js';
import { sureness, type Context } from './context.js';
import type { Label } from './labels.js';

interface Number {
  value: string;
  tokens: Token[];
  label: Label;
}

/** Digits next to a label, also when they are printed in groups. */
function digitsAt(context: Context, label: Label, fits: (digits: string) => boolean): Number | null {
  for (const spot of spotsOf(context, label)) {
    const tokens = spot.tokens.filter((t) => !/^[#:.\-]+$/.test(t.text));
    for (let count = 1; count <= Math.min(4, tokens.length); count++) {
      const part = tokens.slice(0, count);
      const digits = part.map((t) => t.text.replace(/[.,;)]+$/, '')).join('');
      if (!/^[\d-]+$/.test(digits)) break;
      const value = digits.replaceAll('-', '');
      if (fits(value) && !/^\d{2,}$/.test(tokens[count]?.text ?? '')) return { value, tokens: part, label };
    }
  }
  return null;
}

/** The supplier's bank. An account number counts only beside a routing number or with the word bank. */
export function readBank(context: Context): Partial<Record<FieldName, Found>> {
  const fields: Partial<Record<FieldName, Found>> = {};
  const routings: (Number & { valid: boolean })[] = [];
  for (const label of context.labels) {
    if (label.kind !== 'routingNumber') continue;
    const number = digitsAt(context, label, (digits) => digits.length === 9);
    if (number) routings.push({ ...number, valid: isRoutingNumber(number.value) });
  }
  const put = (name: FieldName, { value, tokens }: Number, confidence: number) => {
    const box = unite(tokens.map((t) => t.box));
    fields[name] = { value, confidence: round(confidence * sureness(tokens)), ...(box ? { box } : {}) };
  };
  const valid = routings.filter((r) => r.valid);
  const values = new Set(valid.map((r) => r.value));
  const routing = valid.find((r) => /ach/.test(r.label.phrase)) ?? valid[0] ?? routings[0];
  // A wrong check digit means a misread or mistyped number, so a person has to look.
  if (routing) put('routingNumber', routing, !routing.valid ? 0.3 : values.size > 1 ? 0.7 : 0.97);

  const accounts: (Number & { score: number })[] = [];
  for (const label of context.labels) {
    if (label.kind !== 'account' && label.kind !== 'bankAccount') continue;
    const number = digitsAt(context, label, (digits) => digits.length >= 5 && digits.length <= 17);
    if (!number || number.value === routing?.value) continue;
    const near = routings.some((r) => r.label.cell.page === label.cell.page && Math.abs(r.label.cell.base - label.cell.base) < 7 * label.cell.size && Math.abs(r.label.cell.row.index - label.cell.row.index) <= 5);
    const score = near ? 0.95 : label.kind === 'bankAccount' ? (routing ? 0.8 : 0.72) : 0;
    if (score) accounts.push({ ...number, score });
  }
  accounts.sort((a, b) => b.score - a.score);
  const account = accounts[0];
  if (account) {
    const rivals = accounts.some((a) => a.value !== account.value && a.score > account.score - 0.1);
    put('accountNumber', account, account.score * (rivals ? 0.7 : 1));
  }
  return fields;
}

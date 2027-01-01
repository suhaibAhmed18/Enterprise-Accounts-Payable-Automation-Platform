import type { FieldName, ReadLine, Reading } from '../../src/types.js';
import type { Truth, TruthLine } from './invoice.js';

export type Verdict = 'right' | 'unsure' | 'wrong';
export const SURE = 0.8;

const loose = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const digits = (text: string) => text.replace(/ ext.*/, '').replace(/\D/g, '');

function same(name: FieldName | 'text' | 'amount', read: string, truth: string): boolean {
  switch (name) {
    case 'supplierName':
    case 'billTo':
    case 'supplierEmail':
    case 'text':
      return loose(read) === loose(truth);
    case 'supplierPhone':
      return digits(read) === digits(truth);
    case 'subtotal':
    case 'freight':
    case 'tax':
    case 'taxRate':
    case 'total':
    case 'amount':
      return read !== '' && Math.abs(Number(read) - Number(truth)) < 0.00005;
    default:
      return read === truth;
  }
}

/** Right value; or not, and then whether the reading admits it. A value the page does not print is wrong too. */
export function judge(name: FieldName, reading: Pick<Reading, 'fields'>, truth: Truth): Verdict | null {
  const read = reading.fields[name];
  const wanted = truth.fields[name];
  if (wanted === undefined) return read && read.confidence >= SURE ? 'wrong' : null;
  if (!read) return 'unsure';
  if (same(name, read.value, wanted)) return 'right';
  return read.confidence >= SURE ? 'wrong' : 'unsure';
}

export const isSure = (name: FieldName, reading: Pick<Reading, 'fields'>) => (reading.fields[name]?.confidence ?? 0) >= SURE;

/** One line: amount, quantity, price and the beginning of the description all have to fit. */
function lineFits(read: ReadLine, wanted: TruthLine): boolean {
  const number = (a: string | null, b: string | null) => b === null || (a !== null && same('amount', a, b));
  const [a, b] = [loose(read.description), loose(wanted.description)];
  return number(read.amount, wanted.amount) && number(read.quantity, wanted.quantity) && number(read.unitPrice, wanted.unitPrice) && (a.startsWith(b) || b.startsWith(a) || a.includes(b)) && a.length > 0;
}

export function judgeLines(lines: ReadLine[], truth: TruthLine[]): { verdicts: Verdict[]; misses: string[] } {
  const verdicts: Verdict[] = [];
  const misses: string[] = [];
  const left = [...lines];
  for (const wanted of truth) {
    let at = left.findIndex((line) => lineFits(line, wanted));
    if (at >= 0) verdicts.push('right');
    else {
      at = left.findIndex((line) => line.amount !== null && wanted.amount !== null && same('amount', line.amount, wanted.amount));
      if (at < 0) at = left.findIndex((line) => loose(line.description).slice(0, 8) === loose(wanted.description).slice(0, 8));
      const near = left[at];
      verdicts.push(near && near.confidence >= SURE ? 'wrong' : 'unsure');
      misses.push(`${JSON.stringify(wanted)} read as ${near ? JSON.stringify({ ...near, box: undefined }) : 'nothing'}`);
    }
    if (at >= 0) left.splice(at, 1);
  }
  for (const extra of left) {
    if (extra.confidence >= SURE) verdicts.push('wrong');
    misses.push(`extra line ${JSON.stringify({ ...extra, box: undefined })}`);
  }
  return { verdicts, misses };
}

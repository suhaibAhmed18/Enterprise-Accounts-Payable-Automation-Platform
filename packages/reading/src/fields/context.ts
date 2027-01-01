import { overlap, rowsOf, type PageRows, type Row } from '../layout/rows.js';
import type { PageTokens, Token } from '../layout/tokens.js';
import type { Role } from './roles.js';
import { labelsIn, stackedLabels, type Label } from './labels.js';

/** A document ready to be searched: its rows and every label on them. */
export interface Context {
  pages: PageRows[];
  rows: Row[];
  labels: Label[];
  labelsOf: Map<Row, Label[]>;
  /** Read from an image, so single letters may be wrong. */
  recognized: boolean;
  ourNames: string[];
  /** Usual letter size. */
  size: number;
  /** What people said some wordings on this layout mean. */
  taught: ReadonlyMap<string, Role>;
}

export function contextOf(tokens: PageTokens[], recognized: boolean, ourNames: string[]): Context {
  const pages: PageRows[] = [];
  let count = 0;
  for (const page of tokens) {
    const rows = rowsOf(page, count);
    count += rows.rows.length;
    pages.push(rows);
  }
  const rows = pages.flatMap((page) => page.rows);
  const labelsOf = new Map<Row, Label[]>();
  rows.forEach((row, i) => {
    const found = labelsIn(row, recognized);
    const before = rows[i - 1];
    if (before) {
      for (const label of stackedLabels(before, row, recognized)) {
        // The whole wording says more than its last row alone.
        const alone = found.findIndex((other) => other.cell === label.cell);
        if (alone >= 0 && found[alone]!.strength > label.strength) continue;
        if (alone >= 0) found.splice(alone, 1);
        found.push(label);
      }
    }
    const above = before ? labelsOf.get(before)! : [];
    labelsOf.set(row, found.filter((label) => !insideValue(label, [...found, ...above])));
  });
  const sizes = rows.flatMap((row) => row.tokens.map((t) => t.size)).sort((a, b) => a - b);
  return { pages, rows, labels: [...labelsOf.values()].flat(), labelsOf, recognized, ourNames, size: sizes[sizes.length >> 1] ?? 10, taught: new Map() };
}

/** "Cust order no   JOB 2687": a word like a label that belongs to the value of the label beside or above it. */
function insideValue(label: Label, around: Label[]): boolean {
  const { tokens, row, index } = label.cell;
  if (label.from !== 0 || tokens.length < 2 || tokens.length > 4 || !/^[A-Z]{2,5}$/.test(tokens[0]!.text) || !tokens.slice(1).every((t) => /\d/.test(t.text))) return false;
  return around.some((other) => (other.kind === 'orderNumber' || other.kind === 'number') && other.strength >= 0.9 && other.to === other.cell.tokens.length && (other.cell.row === row ? other.cell.index === index - 1 : overlap(other.cell, label.cell) > 0.5));
}

/** The least sure word decides how sure a value is. */
export const sureness = (tokens: Token[]) => tokens.reduce((least, token) => Math.min(least, token.confidence), 1);

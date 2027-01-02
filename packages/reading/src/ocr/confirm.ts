import { doubt } from '../fields/candidates.js';
import type { Findings } from '../fields/find.js';
import type { FieldName } from '../types.js';
import { parseAmount } from '../values/amount.js';
import type { Engine } from './engine.js';
import { looksAt } from './look.js';
import { placeOf, type Picture } from './read.js';
import { likeItsTwin } from './shapes.js';
import { withDot } from './unread.js';

/** Fields where no sum can show a misread letter. */
const ALONE: FieldName[] = ['number', 'orderNumber', 'date', 'dueDate', 'supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'routingNumber', 'accountNumber', 'total', 'subtotal', 'taxRate'];

/** On scans of 60 layouts, codes that were right had 0.87 and more, and an S that was read as a 5 had 0.62. */
const OTHER = 0.8;

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Reads the most important values once more, larger and on their own, and trusts them less if they come out differently. */
export async function confirm(engine: Engine, { fields }: Findings, pictures: Map<number, Picture>): Promise<void> {
  for (const name of ALONE) {
    const field = fields[name];
    const page = field?.tokens[0]?.page;
    const picture = page && pictures.get(page);
    if (!field || !picture || !field.tokens.every((t) => t.page === page)) continue;
    const before = plain(field.tokens.map((t) => t.text).join(''));
    const [x0, y0, x1, y1] = placeOf(field.tokens);
    const looks = (await looksAt(engine, picture.straight, { x0, y0, x1, y1 })).map((look) => plain(look.text));
    if (!before || !looks.length) continue;
    const same = looks.filter((text) => text === before).length;
    // Most of the looks decide. Amounts that add up have better witnesses than these.
    if (same * 2 > looks.length) field.confidence = round(1 - (1 - field.confidence) * (same > 1 ? 0.5 : 0.75));
    else if (!(['total', 'subtotal'].includes(name) && field.confidence >= 0.9)) field.confidence = round(field.confidence * (same ? 0.84 : 0.7));
    // Looking again does not help when the recognizer sees the same wrong sign each time. The rest of the page does.
    if (name === 'number' || name === 'orderNumber') {
      const ratio = likeItsTwin(picture.straight, picture.tokens.tokens, field.tokens);
      if (ratio !== null && ratio < OTHER) doubt(field, 0.7);
    }
    field.confidence = Math.min(field.confidence, field.most ?? 1);
  }
}

/** How many numbers of one document get another look. */
const MOST = 60;

/**
 * Looks once more at numbers that do not fit together. Where most looks see something else than before, such
 * as a dot that was lost, the word is corrected. What the sums would need plays no part in it.
 */
export async function lookAtDoubts(engine: Engine, { doubts }: Findings, pictures: Map<number, Picture>): Promise<boolean> {
  let changed = false;
  for (const token of new Set(doubts.slice(0, MOST))) {
    const picture = pictures.get(token.page);
    if (!picture) continue;
    const [x0, y0, x1, y1] = placeOf([token]);
    const spot = { x0, y0, x1, y1 };
    const looks = (await looksAt(engine, picture.straight, spot)).map((look) => look.text.replace(/^[|[\]]+|[|[\]]+$/g, ''));
    const most = looks.find((text) => text !== token.text && parseAmount(text) && looks.filter((t) => t === text).length * 2 > looks.length);
    const other = most ?? (/^\d{2,6}$/.test(token.text) ? withDot(picture.straight, spot, token.text) : null);
    if (!other) continue;
    token.text = other;
    token.confidence = Math.min(token.confidence, 0.85);
    changed = true;
  }
  return changed;
}

const round = (n: number) => Math.round(n * 100) / 100;

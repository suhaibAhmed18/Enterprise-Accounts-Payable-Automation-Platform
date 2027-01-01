import type { Findings } from '../fields/find.js';
import type { FieldName } from '../types.js';
import type { Engine } from './engine.js';
import { lookAt, placeOf, type Picture } from './read.js';

/** Fields where no sum can show a misread letter. */
const ALONE: FieldName[] = ['number', 'orderNumber', 'date', 'dueDate', 'supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'routingNumber', 'accountNumber', 'total', 'subtotal', 'taxRate'];

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Reads the most important values once more, larger and on their own, and trusts them less if they come out differently. */
export async function confirm(engine: Engine, { fields }: Findings, pictures: Map<number, Picture>): Promise<void> {
  for (const name of ALONE) {
    const field = fields[name];
    const page = field?.tokens[0]?.page;
    const picture = page && pictures.get(page);
    if (!field || !picture || !field.tokens.every((t) => t.page === page)) continue;
    const again = await lookAt(engine, picture.straight, ...placeOf(field.tokens));
    const before = plain(field.tokens.map((t) => t.text).join(''));
    if (!again || !before) continue;
    const after = plain(again.text);
    if (after === before || after.includes(before)) field.confidence = Math.round((1 - (1 - field.confidence) * 0.6) * 100) / 100;
    // Amounts that add up have better witnesses than one more look.
    else if (!(['total', 'subtotal'].includes(name) && field.confidence >= 0.9)) field.confidence = Math.round(field.confidence * 72) / 100;
  }
}

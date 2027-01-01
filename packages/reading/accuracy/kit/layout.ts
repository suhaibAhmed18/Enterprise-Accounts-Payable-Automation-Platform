import type { FieldName } from '../../src/types.js';
import { makeInvoice, truthOf, type Invoice, type InvoiceOptions, type Truth } from './invoice.js';
import { Random } from './random.js';
import { Sheet, type SheetOptions } from './sheet.js';

export interface Sample {
  id: string;
  pdf: Uint8Array;
  truth: Truth;
}

/** What `truthOf` leaves out because the layout does not print it. */
export type Omitted = FieldName | 'quantity' | 'unitPrice' | 'itemNumber';

export interface Layout {
  id: string;
  make(seed: number): Promise<Sample>;
}

/**
 * One invoice layout. `draw` prints the invoice and gives back what it left out,
 * or a changed truth when the page says something the invoice itself does not.
 */
export function layout(
  id: string,
  options: InvoiceOptions & SheetOptions,
  draw: (sheet: Sheet, invoice: Invoice, random: Random) => Omitted[] | Truth,
): Layout {
  return {
    id,
    async make(seed) {
      const random = new Random(seed * 1009 + [...id].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) % 99991);
      const invoice = makeInvoice(random, options);
      const sheet = await Sheet.create(options);
      const result = draw(sheet, invoice, random);
      return { id: `${id}#${seed}`, pdf: await sheet.save(), truth: Array.isArray(result) ? truthOf(invoice, result) : result };
    },
  };
}

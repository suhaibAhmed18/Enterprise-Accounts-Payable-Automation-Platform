/** Prints the rows and labels of one tuning invoice. */
import { PdfFile } from '../src/pages/pdf.js';
import { tokensOfText } from '../src/layout/tokens.js';
import { contextOf } from '../src/fields/context.js';
import { readGoods } from '../src/fields/table.js';
import { tuned } from './tuned/index.js';

const [id = '', seed = '1'] = process.argv.slice(2);
const sample = await tuned.find((l) => l.id.includes(id))!.make(Number(seed));
const pdf = await PdfFile.open(sample.pdf.slice());
const pages = [];
for (let n = 1; n <= pdf.count; n++) pages.push(tokensOfText(n, await pdf.text(n)));
await pdf.close();
const context = contextOf(pages, false, []);
const goods = readGoods(context);
for (const row of context.rows) {
  console.log(`${goods.rows.has(row) ? '*' : ' '} ${row.page} ${row.base.toFixed(0)} ${row.cells.map((c) => `[${c.text}]`).join(' ')}   ${context.labelsOf.get(row)!.map((l) => `${l.kind}(${l.phrase})${l.leads ? '' : '-'}`).join(' ')}`);
}

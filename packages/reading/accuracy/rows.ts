/**
 * For work on the reader: prints the rows, cells and labels it sees on one layout, and the cleaned picture of a scan.
 *   node build/accuracy/rows.js <part of an id> <seed> [scan style]
 */
import { writeFileSync } from 'node:fs';
import { Engine } from '../src/ocr/engine.js';
import { readPicture } from '../src/ocr/read.js';
import type { Token } from '../src/layout/tokens.js';
import { png, scan } from './kit/scan.js';
import { styles, type StyleName } from './kit/styles.js';
import { PdfFile } from '../src/pages/pdf.js';
import { tokensOfText } from '../src/layout/tokens.js';
import { contextOf } from '../src/fields/context.js';
import { readGoods } from '../src/fields/table.js';
import { reviewed } from './reviewed/index.js';
import { tuned } from './tuned/index.js';

const [id = '', seed = '1', style = ''] = process.argv.slice(2);
const sample = await [...tuned, ...reviewed].find((l) => l.id.includes(id))!.make(Number(seed));
const pages = [];
if (style) {
  const engine = await Engine.start();
  const { dpi } = styles[style as StyleName];
  for (const [i, picture] of (await scan(sample.pdf, styles[style as StyleName], Number(seed))).entries()) {
    const read = await readPicture(engine, i + 1, picture, dpi, true);
    pages.push(read.tokens);
    writeFileSync(`picture-${i + 1}.png`, png(read.straight));
  }
  await engine.stop();
} else {
  const pdf = await PdfFile.open(sample.pdf.slice());
  for (let n = 1; n <= pdf.count; n++) pages.push(tokensOfText(n, await pdf.text(n)));
  await pdf.close();
}
const context = contextOf(pages, !!style, []);
const goods = readGoods(context);
const show = (t: Token) => (style ? `${t.text}${t.confidence < 0.9 ? `<${t.confidence}>` : ''}` : t.text);
for (const row of context.rows) {
  console.log(`${goods.rows.has(row) ? '*' : ' '} ${row.page} ${row.base.toFixed(0)} ${row.cells.map((c) => `[${c.tokens.map(show).join(' ')}]`).join(' ')}   ${context.labelsOf.get(row)!.map((l) => `${l.kind}(${l.phrase})${l.leads ? '' : '-'}`).join(' ')}`);
}

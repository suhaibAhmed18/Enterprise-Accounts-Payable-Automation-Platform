/** Reads scans of the tuning set and shows what goes wrong. */
import { Engine } from '../src/ocr/engine.js';
import { confirm } from '../src/ocr/confirm.js';
import { readPicture, type Picture } from '../src/ocr/read.js';
import { findFields } from '../src/fields/find.js';
import type { FieldName } from '../src/types.js';
import { judge, judgeLines } from './kit/score.js';
import { scan } from './kit/scan.js';
import { styleNames, styles, type StyleName } from './kit/styles.js';
import { reviewed } from './reviewed/index.js';
import { tuned } from './tuned/index.js';

const FIELDS: FieldName[] = ['supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'billTo', 'number', 'date', 'dueDate', 'orderNumber', 'currency', 'subtotal', 'freight', 'tax', 'taxRate', 'total', 'routingNumber', 'accountNumber'];
const [only = '', seeds = '1', style = ''] = process.argv.slice(2);
const count = { right: 0, unsure: 0, wrong: 0, low: 0 };
const lineCount = { right: 0, unsure: 0, wrong: 0 };
const engine = await Engine.start();
let time = 0;
let n = 0;
let k = 0;
for (const layout of only === 'reviewed' ? reviewed : tuned.filter((l) => l.id.includes(only))) {
  for (const seed of seeds.split(',').map(Number)) {
    const name = (style || styleNames[k++ % styleNames.length]) as StyleName;
    const sample = await layout.make(seed);
    const pictures = await scan(sample.pdf, styles[name], seed);
    const start = performance.now();
    const pages = [];
    const quality = [];
    const shown = new Map<number, Picture>();
    for (const [i, picture] of pictures.entries()) {
      const read = await readPicture(engine, i + 1, picture, styles[name].dpi, true);
      pages.push(read.tokens);
      shown.set(i + 1, read);
      quality.push(read.quality.toFixed(2));
    }
    const result = findFields(pages, { recognized: true, ourNames: sample.truth.ourNames });
    await confirm(engine, result, shown);
    time += performance.now() - start;
    n += pictures.length;
    const notes: string[] = [];
    for (const field of FIELDS) {
      const verdict = judge(field, result, sample.truth);
      if (!verdict) continue;
      count[verdict]++;
      const read = result.fields[field];
      if (verdict !== 'right') notes.push(`${verdict.toUpperCase()} ${field}: ${sample.truth.fields[field]} read as ${read?.value} (${read?.confidence})`);
      else if (read!.confidence < 0.8) {
        count.low++;
        notes.push(`low ${field}: ${read!.value} (${read!.confidence})`);
      }
    }
    const { verdicts, misses } = judgeLines(result.lines, sample.truth.lines);
    for (const v of verdicts) lineCount[v]++;
    notes.push(...misses.slice(0, 3).map((m) => `LINE ${m}`));
    console.log(`${sample.id} ${name} q=${quality}\n  ${notes.join('\n  ')}`);
  }
}
console.log(count, lineCount, `${(time / n).toFixed(0)} ms per page`);
await engine.stop();

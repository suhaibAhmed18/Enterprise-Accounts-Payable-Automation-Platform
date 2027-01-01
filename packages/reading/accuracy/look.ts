/** Shows what goes wrong on the tuning set. The held-out set is never shown here. */
import { PdfFile } from '../src/pages/pdf.js';
import { tokensOfText } from '../src/layout/tokens.js';
import { findFields } from '../src/fields/find.js';
import type { FieldName } from '../src/types.js';
import { judge, judgeLines } from './kit/score.js';
import { forms } from './tuned/forms.js';
import { harder } from './tuned/harder.js';
import { reviewed } from './reviewed/index.js';
import { tuned } from './tuned/index.js';

const FIELDS: FieldName[] = ['supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'billTo', 'number', 'date', 'dueDate', 'orderNumber', 'currency', 'subtotal', 'freight', 'tax', 'taxRate', 'total', 'routingNumber', 'accountNumber'];
const [only = '', seeds = '1,2,3', names = 'ours'] = process.argv.slice(2);
const count = { right: 0, unsure: 0, wrong: 0, low: 0 };
const lineCount = { right: 0, unsure: 0, wrong: 0 };
for (const layout of only === 'reviewed' ? reviewed : only === 'forms' ? forms : only === 'harder' ? harder : [...tuned, ...reviewed].filter((l) => l.id.includes(only))) {
  for (const seed of seeds.split(',').map(Number)) {
    const sample = await layout.make(seed);
    const pdf = await PdfFile.open(sample.pdf.slice());
    const pages = [];
    for (let n = 1; n <= pdf.count; n++) pages.push(tokensOfText(n, await pdf.text(n)));
    await pdf.close();
    const result = findFields(pages, { recognized: false, ourNames: names === 'ours' ? sample.truth.ourNames : [] });
    const notes: string[] = [];
    for (const name of FIELDS) {
      const verdict = judge(name, result, sample.truth);
      if (!verdict) continue;
      count[verdict]++;
      const read = result.fields[name];
      if (verdict !== 'right') notes.push(`${verdict.toUpperCase()} ${name}: ${sample.truth.fields[name]} read as ${read?.value} (${read?.confidence})`);
      else if (read!.confidence < 0.8) {
        count.low++;
        notes.push(`low ${name}: ${read!.value} (${read!.confidence})`);
      }
    }
    const { verdicts, misses } = judgeLines(result.lines, sample.truth.lines);
    for (const v of verdicts) lineCount[v]++;
    notes.push(...misses.slice(0, 4).map((m) => `LINE ${m}`));
    if (notes.length) console.log(`${sample.id}\n  ${notes.join('\n  ')}\n  ${result.problems.join(' | ')}`);
  }
}
console.log(count, lineCount);

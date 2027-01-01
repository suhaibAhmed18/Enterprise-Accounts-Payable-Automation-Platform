/** Shows what one corrected invoice changes on the strange layouts. */
import { findFields } from '../src/fields/find.js';
import { tokensOfText, wordOf } from '../src/layout/tokens.js';
import { learn } from '../src/learn.js';
import { PdfFile } from '../src/pages/pdf.js';
import type { FieldName, LayoutHints, Reading } from '../src/types.js';
import type { Sample } from './kit/layout.js';
import { judge } from './kit/score.js';
import { strange } from './tuned/strange.js';

async function read(sample: Sample, hints?: LayoutHints): Promise<Reading> {
  const pdf = await PdfFile.open(sample.pdf.slice());
  const pages = [];
  for (let n = 1; n <= pdf.count; n++) pages.push(tokensOfText(n, await pdf.text(n)));
  await pdf.close();
  const found = findFields(pages, { recognized: false, ourNames: sample.truth.ourNames, ...(hints ? { hints } : {}) });
  return { engine: 'text', pages: pages.length, ...found, words: pages.flatMap((p) => p.tokens.map((t) => wordOf(t, false))) };
}
const show = (reading: Reading, sample: Sample) =>
  (Object.keys({ ...sample.truth.fields, ...reading.fields }) as FieldName[]).map((name) => [name, judge(name, reading, sample.truth), sample.truth.fields[name], reading.fields[name]?.value, reading.fields[name]?.confidence] as const).filter(([, verdict, , , sure]) => verdict !== 'right' || (sure ?? 0) < 0.8).filter(([, v]) => v).map((r) => r.join(' ')).join('\n    ');

for (const layout of strange) {
  const first = await layout.make(1);
  const reading = await read(first);
  const hints = learn(reading, first.truth.fields);
  console.log(layout.id, '\n  first\n   ', show(reading, first), '\n', JSON.stringify(hints.fields), '\n avoid', JSON.stringify(hints.avoid), '\n fixed', JSON.stringify(hints.fixed), hints.anchors.length);
  for (const seed of [2, 3, 4]) {
    const next = await layout.make(seed);
    console.log(`  #${seed} without\n    ${show(await read(next), next)}\n  #${seed} with\n    ${show(await read(next, hints), next)}`);
  }
}

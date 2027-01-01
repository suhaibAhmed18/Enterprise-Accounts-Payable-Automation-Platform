import { expect, it } from 'vitest';
import { findFields } from '../src/fields/find.js';
import { tokensOfText } from '../src/layout/tokens.js';
import { PdfFile } from '../src/pages/pdf.js';
import type { FieldName } from '../src/types.js';
import { judge, judgeLines } from '../accuracy/kit/score.js';
import { tuned } from '../accuracy/tuned/index.js';

// A seed that was never used while the reader was written.
const SEED = 77;

it(`reads ${tuned.length} different layouts without a confident mistake`, async () => {
  const wrong: string[] = [];
  const missed: string[] = [];
  let count = 0;
  for (const layout of tuned) {
    const sample = await layout.make(SEED);
    const pdf = await PdfFile.open(sample.pdf);
    const pages = [];
    for (let n = 1; n <= pdf.count; n++) pages.push(tokensOfText(n, await pdf.text(n)));
    await pdf.close();
    const reading = findFields(pages, { recognized: false, ourNames: sample.truth.ourNames });
    for (const name of new Set([...Object.keys(sample.truth.fields), ...Object.keys(reading.fields)]) as Set<FieldName>) {
      const verdict = judge(name, reading, sample.truth);
      if (!verdict) continue;
      count++;
      if (verdict !== 'right') (verdict === 'wrong' ? wrong : missed).push(`${sample.id} ${name}: ${reading.fields[name]?.value} instead of ${sample.truth.fields[name]}`);
    }
    const lines = judgeLines(reading.lines, sample.truth.lines);
    wrong.push(...lines.misses.map((miss) => `${sample.id} ${miss}`));
  }
  expect(tuned.length).toBeGreaterThanOrEqual(40);
  expect(wrong).toEqual([]);
  expect(missed.length).toBeLessThan(count * 0.01);
});

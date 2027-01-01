/**
 * For work on the reader: shows each mistake on the layouts it is tuned on, never on the held-out ones.
 *   node build/accuracy/look.js [part of an id] [seeds] [text | a scan style | all]
 */
import { findFields } from '../src/fields/find.js';
import { tokensOfText, type PageTokens } from '../src/layout/tokens.js';
import { confirm, lookAtDoubts } from '../src/ocr/confirm.js';
import { Engine } from '../src/ocr/engine.js';
import { readPicture, type Picture } from '../src/ocr/read.js';
import { PdfFile } from '../src/pages/pdf.js';
import type { FieldName } from '../src/types.js';
import { scan } from './kit/scan.js';
import { judge, judgeLines, SURE } from './kit/score.js';
import { styleNames, styles, type StyleName } from './kit/styles.js';
import { reviewed } from './reviewed/index.js';
import { tuned } from './tuned/index.js';

const [part = '', seeds = '1,2', how = 'text'] = process.argv.slice(2);
const fields = { right: 0, unsure: 0, wrong: 0, low: 0 };
const lines = { right: 0, unsure: 0, wrong: 0 };
const engine = how === 'text' ? null : await Engine.start();
let turn = 0;

for (const layout of [...tuned, ...reviewed].filter((l) => l.id.includes(part))) {
  for (const seed of seeds.split(',').map(Number)) {
    const sample = await layout.make(seed);
    const pages: PageTokens[] = [];
    const pictures = new Map<number, Picture>();
    const style = (how === 'all' ? styleNames[turn++ % styleNames.length] : how) as StyleName;
    if (engine) {
      for (const [i, picture] of (await scan(sample.pdf, styles[style], seed)).entries()) {
        const read = await readPicture(engine, i + 1, picture, styles[style].dpi, true);
        pages.push(read.tokens);
        pictures.set(i + 1, read);
      }
    } else {
      const pdf = await PdfFile.open(sample.pdf.slice());
      for (let n = 1; n <= pdf.count; n++) pages.push(tokensOfText(n, await pdf.text(n)));
      await pdf.close();
    }
    const find = () => findFields(pages, { recognized: !!engine, ourNames: sample.truth.ourNames });
    let found = find();
    if (engine) {
      if (await lookAtDoubts(engine, found, pictures)) found = find();
      await confirm(engine, found, pictures);
    }

    const notes: string[] = [];
    for (const name of new Set([...Object.keys(sample.truth.fields), ...Object.keys(found.fields)]) as Set<FieldName>) {
      const verdict = judge(name, found, sample.truth);
      if (!verdict) continue;
      const { value, confidence = 0 } = found.fields[name] ?? {};
      fields[verdict]++;
      if (verdict !== 'right') notes.push(`${verdict.toUpperCase()} ${name}: ${value} (${confidence}) instead of ${sample.truth.fields[name]}`);
      else if (confidence < SURE) {
        fields.low++;
        notes.push(`low ${name}: ${value} (${confidence})`);
      }
    }
    const { verdicts, misses } = judgeLines(found.lines, sample.truth.lines);
    for (const verdict of verdicts) lines[verdict]++;
    notes.push(...misses.slice(0, 5).map((miss) => `line ${miss}`));
    if (notes.length) console.log(`${sample.id} ${engine ? style : ''}\n  ${notes.join('\n  ')}`);
  }
}
console.log('fields', fields, 'lines', lines);
await engine?.stop();

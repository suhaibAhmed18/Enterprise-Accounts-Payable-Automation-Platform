/** How well the shapes on a page tell S from 5 and the like. Only on layouts that may be looked at: node build/accuracy/twins.js [part] [of] [pattern for the id, in every style] */
import { findFields } from '../src/fields/find.js';
import { Engine } from '../src/ocr/engine.js';
import { readPicture } from '../src/ocr/read.js';
import { likeItsTwin } from '../src/ocr/shapes.js';
import { scan } from './kit/scan.js';
import { judge } from './kit/score.js';
import { styleNames, styles } from './kit/styles.js';
import { sets } from './sets.js';

const [part = 0, of = 1] = process.argv.slice(2, 4).map(Number);
const pattern = process.argv[4];
const engine = await Engine.start();
const open = [...sets.reviewed, ...sets.tuned];
const jobs = pattern ? open.filter((l) => new RegExp(pattern).test(l.id)).flatMap((layout) => styleNames.flatMap((style, i) => [202, 210 + i].map((seed) => ({ layout, seed, style })))) : open.flatMap((layout, i) => [201, 202, 203].map((seed, n) => ({ layout, seed, style: styleNames[(i * 3 + n * 3) % styleNames.length]! })));
for (const { layout, seed, style } of jobs.filter((_, i) => i % of === part)) {
  const sample = await layout.make(seed);
  const [first] = await scan(sample.pdf, styles[style], seed);
  const read = await readPicture(engine, 1, first!, styles[style].dpi, true);
  const found = findFields([read.tokens], { recognized: true, ourNames: sample.truth.ourNames });
  for (const name of ['number', 'orderNumber'] as const) {
    const field = found.fields[name];
    if (!field?.tokens.length) continue;
    const ratio = likeItsTwin(read.straight, read.tokens.tokens, field.tokens);
    if (ratio !== null) console.log(`${judge(name, found, sample.truth)}\t${ratio.toFixed(2)}\t${layout.id}#${seed} ${style} ${name} ${field.value} (${field.confidence}) page ${sample.truth.fields[name]}`);
  }
}
await engine.stop();

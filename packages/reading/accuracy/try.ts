import { writeFileSync, mkdirSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { grayOfCanvas } from '../src/pages/gray.js';
import { evenOut, withoutRules, speckle, despeckle } from '../src/ocr/clean.js';
import { adjust, slantOf } from '../src/ocr/turn.js';
import { Engine, type Mode } from '../src/ocr/engine.js';
import { classic } from './tuned/classic.js';
import { scan, png, jpeg, type ScanStyle } from './kit/scan.js';

const out = process.argv[2]!;
mkdirSync(out, { recursive: true });
const engine = await Engine.start();
const styles: Record<string, ScanStyle> = {
  plain: { dpi: 200 },
  tilt: { dpi: 200, tilt: 1.3, noise: 12, blur: 0.6, jpeg: 50 },
  pale: { dpi: 200, tilt: -0.7, ink: 120, paper: 225, shade: 0.25, noise: 8, jpeg: 60 },
};
for (const layout of classic.filter((_, i) => i % 3 === 0)) {
  const sample = await layout.make(1);
  const wanted = [...new Set([...Object.values(sample.truth.fields), ...sample.truth.lines.flatMap((l) => [l.amount, l.unitPrice, l.itemNumber])].filter((v) => v && /\d/.test(v) && !/^\d{4}-/.test(v)).map((v) => v!.replace('-', '')))];
  for (const [name, style] of Object.entries(styles)) {
    const raw = (await scan(sample.pdf, style))[0]!;
    const canvas = createCanvas(raw.width, raw.height);
    canvas.getContext('2d').drawImage(await loadImage(style.jpeg ? jpeg(raw, style.jpeg) : png(raw)), 0, 0);
    const page = grayOfCanvas(canvas);
    let t = performance.now();
    const even = evenOut(page, style.dpi);
    const bare = withoutRules(even, style.dpi);
    const slant = slantOf(bare, style.dpi);
    const t1 = performance.now() - t;
    const straight = adjust(even, 300 / style.dpi, -slant.degrees);
    const ready = withoutRules(straight, 300);
    const t2 = performance.now() - t;
    writeFileSync(`${out}/${layout.id}-${name}.png`, png(ready));
    const results: string[] = [];
    for (const [label, pic, mode] of [['page', ready, 'page'], ['scattered', ready, 'scattered'], ['block', ready, 'block'], ['raw', adjust(page, 1.5, -slant.degrees), 'scattered'], ['rules', straight, 'scattered'], ['rules page', straight, 'page']] as const) {
      t = performance.now();
      const words = await engine.words(pic, mode as Mode, 300);
      const text = words.map((w) => w.text).join(' ').replace(/[,$-]/g, '').toLowerCase();
      const missing = wanted.filter((w) => !text.includes(w.replace(/[,$-]/g, '').toLowerCase()));
      results.push(`${label}: ${missing.length} missing ${missing.slice(0, 4)} ${(performance.now() - t).toFixed()}ms`);
    }
    console.log(layout.id, name, wanted.length, slant, speckle(even).toFixed(3), t1.toFixed(), t2.toFixed(), '\n  ', results.join('\n   '));
  }
}
void despeckle;
await engine.stop();

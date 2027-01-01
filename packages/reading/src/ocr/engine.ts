import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createWorker, type PSM, type Worker } from 'tesseract.js';
import type { Gray } from '../pages/gray.js';

/** A word as recognized, in pixels of the picture that was given. */
export interface RawWord {
  text: string;
  /** From 0 to 1. */
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Baseline under the middle of the word. */
  base: number;
  /** Height of the line it stands in, about the size of the letters. */
  row: number;
}

/** How tesseract looks for text: a page with columns, loose pieces anywhere, one line, or one letter. */
export type Mode = 'page' | 'scattered' | 'line' | 'letter';
const MODES: Record<Mode, string> = { page: '3', scattered: '11', line: '7', letter: '10' };

const data = dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json'));

/** English text recognition from files of this package only; nothing is ever downloaded. */
export class Engine {
  private constructor(private readonly worker: Worker) {}

  static async start(): Promise<Engine> {
    const worker = await createWorker('eng', 1, {
      langPath: join(data, '4.0.0_best_int'),
      cacheMethod: 'none',
      gzip: true,
      // Without a handler the library throws outside of any promise.
      errorHandler: () => undefined,
    });
    return new Engine(worker);
  }

  async words(picture: Gray, mode: Mode, dpi = 300): Promise<RawWord[]> {
    await this.worker.setParameters({
      tessedit_pageseg_mode: MODES[mode] as PSM,
      user_defined_dpi: String(Math.round(dpi)),
    });
    const { data: page } = await this.worker.recognize(pgm(picture), {}, { text: false, blocks: true });
    const words: RawWord[] = [];
    for (const block of page.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          const { x0, y0, x1, y1 } = line.baseline;
          const slope = x1 > x0 ? (y1 - y0) / (x1 - x0) : 0;
          for (const word of line.words) {
            if (!word.text.trim()) continue;
            const box = word.bbox;
            words.push({
              text: word.text.trim(),
              confidence: Math.max(0, Math.min(1, word.confidence / 100)),
              x0: box.x0,
              y0: box.y0,
              x1: box.x1,
              y1: box.y1,
              base: y0 + slope * ((box.x0 + box.x1) / 2 - x0),
              row: line.rowAttributes?.rowHeight ?? box.y1 - box.y0,
            });
          }
        }
      }
    }
    return words;
  }

  async stop(): Promise<void> {
    await this.worker.terminate();
  }
}

/** The simplest picture format leptonica reads, so no time goes into compression. */
function pgm({ width, height, data: pixels }: Gray): Buffer {
  return Buffer.concat([Buffer.from(`P5\n${width} ${height}\n255\n`, 'latin1'), pixels]);
}

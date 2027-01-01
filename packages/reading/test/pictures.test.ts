import { describe, expect, it } from 'vitest';
import { evenOut } from '../src/ocr/clean.js';
import { merge } from '../src/ocr/merge.js';
import type { RawWord } from '../src/ocr/engine.js';
import { slantOf, turn } from '../src/ocr/turn.js';
import { likelyDpi } from '../src/pages/check.js';
import type { Gray } from '../src/pages/gray.js';

/** A page with rows of short dashes, as letters look from afar. */
function rows(width: number, height: number, degrees: number, ink = 0, paper = 255): Gray {
  const data = new Uint8Array(width * height).fill(paper);
  const slant = Math.tan((degrees * Math.PI) / 180);
  for (let y = 60; y < height - 60; y += 40) {
    for (let x = 60; x < width - 60; x++) {
      if (x % 22 > 15) continue;
      for (let k = 0; k < 14; k++) {
        const at = Math.round(y + k + (x - width / 2) * slant);
        if (at >= 0 && at < height && (k % 7 < 3 || x % 22 < 4)) data[at * width + x] = ink;
      }
    }
  }
  return { width, height, data };
}

describe('pictures', () => {
  it.each([-3, -0.8, 0, 1.4, 4])('measures a tilt of %s degrees', (degrees) => {
    const found = slantOf(rows(1200, 1500, degrees), 150);
    expect(found.sideways).toBe(false);
    expect(Math.abs(found.degrees - degrees)).toBeLessThan(0.3);
  });

  it('notices a page that lies on its side', () => expect(slantOf(turn(rows(1200, 1500, 0), 90), 150).sideways).toBe(true));

  it('turns a page around four times without changing it', () => {
    const page = rows(300, 200, 1);
    expect(turn(turn(turn(turn(page, 90), 90), 90), 90)).toEqual(page);
    expect(turn(turn(page, 180), 180)).toEqual(page);
    expect(turn(page, 270)).toEqual(turn(turn(page, 180), 90));
  });

  it('makes pale print on gray paper black on white', () => {
    const pale = rows(1200, 1500, 0, 130, 205);
    const even = evenOut(pale, 200);
    const at = pale.data.indexOf(130) + 1;
    expect(even.data[at]).toBeLessThan(40);
    expect(even.data[0]).toBeGreaterThan(240);
  });

  it('turns white letters on a dark band black', () => {
    const page = rows(1200, 1500, 0);
    for (let y = 300; y < 380; y++) for (let x = 50; x < 1150; x++) page.data[y * 1200 + x] = y > 325 && y < 355 && x % 30 < 8 ? 255 : 40;
    const even = evenOut(page, 200);
    expect(even.data[340 * 1200 + 304]).toBeLessThan(60);
    expect(even.data[310 * 1200 + 310]).toBeGreaterThan(200);
  });

  it('believes a resolution only if it makes a likely page', () => {
    expect(likelyDpi(1700, 2200, 200)).toBe(200);
    expect(Math.round(likelyDpi(3024, 4032, 72))).toBe(367);
    expect(Math.round(likelyDpi(1700, 2200, null))).toBe(200);
  });
});

describe('two readings of a page', () => {
  const word = (text: string, x0: number, confidence = 0.9, wide = text.length * 20): RawWord => ({ text, confidence, x0, y0: 100, x1: x0 + wide, y1: 130, base: 130, row: 40 });

  it('are surer together where they agree', () => expect(merge([word('Total', 0)], [word('Total', 1)])).toMatchObject([{ text: 'Total', confidence: expect.closeTo(0.99, 1) }]));
  it('doubt a word they read differently', () => {
    const [only] = merge([word('INV-1023', 0, 0.93)], [word('INV-1028', 0, 0.9)]);
    expect(only).toMatchObject({ text: 'INV-1023', rival: 'INV-1028' });
    expect(only!.confidence).toBeLessThan(0.65);
  });
  it('keep a word only one of them saw', () => expect(merge([word('Total', 0)], [word('Total', 0), word('7', 300)]).map((w) => w.text)).toEqual(['Total', '7']));
  it('join an amount that fell apart at its dot', () => expect(merge([word('1,506', 0), word('.', 102, 0.5, 4), word('56', 110)], [word('1,506.56', 0, 0.9, 150)])).toMatchObject([{ text: '1,506.56' }]));
});

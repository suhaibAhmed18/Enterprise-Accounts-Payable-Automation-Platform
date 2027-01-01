import type { Gray } from '../pages/gray.js';
import { shrink } from './clean.js';
import type { RawWord } from './engine.js';

interface Spot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const HALF = 2;

/**
 * Finds letters and digits that no reading has reported, mostly single digits standing alone in a column.
 * `page` has no ruled lines; `usual` is the usual height of a line on it.
 */
export function unreadSpots(page: Gray, words: RawWord[], usual: number): Spot[] {
  const small = shrink(page, HALF);
  const { width, height } = small;
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) ink[i] = small.data[i]! < 150 ? 1 : 0;
  for (const word of words) {
    const [x0, x1] = [Math.max(0, Math.floor(word.x0 / HALF) - 2), Math.min(width - 1, Math.ceil(word.x1 / HALF) + 2)];
    const [y0, y1] = [Math.max(0, Math.floor(word.y0 / HALF) - 2), Math.min(height - 1, Math.ceil(word.y1 / HALF) + 2)];
    for (let y = y0; y <= y1; y++) ink.fill(0, y * width + x0, y * width + x1 + 1);
  }
  const tall = (usual * 0.72) / HALF;
  const glyphs = shapes(ink, width, height).filter((s) => {
    const h = s.y1 - s.y0 + 1;
    const w = s.x1 - s.x0 + 1;
    return h > tall * 0.62 && h < tall * 1.75 && w < h * 1.5 && s.ink > h * 1.2 && s.ink > w * h * 0.16;
  });
  // Neighbors on one line are one word.
  const groups: Spot[] = [];
  for (const glyph of glyphs.sort((a, b) => a.x0 - b.x0)) {
    const h = glyph.y1 - glyph.y0;
    const near = groups.find((g) => glyph.x0 - g.x1 < h * 0.5 && glyph.x0 >= g.x0 && Math.abs(g.y1 - glyph.y1) < h * 0.3);
    if (near) Object.assign(near, { x1: Math.max(near.x1, glyph.x1), y0: Math.min(near.y0, glyph.y0), y1: Math.max(near.y1, glyph.y1) });
    else groups.push({ x0: glyph.x0, y0: glyph.y0, x1: glyph.x1, y1: glyph.y1 });
  }
  return groups.map((g) => ({ x0: g.x0 * HALF, y0: g.y0 * HALF, x1: (g.x1 + 1) * HALF, y1: (g.y1 + 1) * HALF }));
}

/** Connected ink, with its box and its size. */
function shapes(ink: Uint8Array, width: number, height: number): (Spot & { ink: number })[] {
  const found: (Spot & { ink: number })[] = [];
  const stack: number[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start]) continue;
    const shape = { x0: width, y0: height, x1: 0, y1: 0, ink: 0 };
    stack.push(start);
    ink[start] = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      shape.ink++;
      if (x < shape.x0) shape.x0 = x;
      if (x > shape.x1) shape.x1 = x;
      if (y < shape.y0) shape.y0 = y;
      if (y > shape.y1) shape.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (ink[j]) {
            ink[j] = 0;
            stack.push(j);
          }
        }
      }
    }
    found.push(shape);
    if (found.length > 20_000) break;
  }
  return found;
}

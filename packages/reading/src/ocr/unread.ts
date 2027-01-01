import type { Gray } from '../pages/gray.js';
import { shrink } from './clean.js';
import type { RawWord } from './engine.js';

export interface Spot {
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

/**
 * Finds the dot in a number that came out without one: "29" for 2.9. Gives the number with the dot where
 * its ink stands between the digits, or null when there is none or when the picture is not clear.
 */
export function withDot({ width, data }: Gray, spot: Spot, digits: string): string | null {
  const [x0, y0, x1, y1] = [Math.max(0, Math.round(spot.x0) - 3), Math.round(spot.y0), Math.min(width, Math.round(spot.x1) + 3), Math.round(spot.y1) + 4];
  const [wide, tall] = [x1 - x0, y1 - y0];
  const ink = new Uint8Array(wide * tall);
  for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) ink[y * wide + x] = (data[(y + y0) * width + x + x0] ?? 255) < 140 ? 1 : 0;
  const found = shapes(ink, wide, tall).sort((a, b) => a.x0 - b.x0);
  const height = Math.max(...found.map((s) => s.y1 - s.y0 + 1));
  const numbers = found.filter((s) => s.y1 - s.y0 + 1 > height * 0.8);
  const floor = Math.max(...numbers.map((s) => s.y1));
  const dots = found.filter((s) => {
    const [w, h] = [s.x1 - s.x0 + 1, s.y1 - s.y0 + 1];
    return h < height * 0.26 && w < height * 0.26 && h > height * 0.08 && w > height * 0.08 && Math.abs(s.y1 - floor) < height * 0.12 && s.x0 > numbers[0]!.x0 && s.x1 < numbers.at(-1)!.x1;
  });
  if (dots.length !== 1 || numbers.length !== digits.length) return null;
  const before = numbers.filter((s) => s.x0 < dots[0]!.x0).length;
  return `${digits.slice(0, before)}.${digits.slice(before)}`;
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

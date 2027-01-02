import type { Token } from '../layout/tokens.js';
import type { Gray } from '../pages/gray.js';
import { placeOf } from './read.js';

/**
 * Some typefaces make two signs so alike that the recognizer takes one for the other every time it looks. O and 0, or I and 1, are
 * not here: in many typefaces they are the same shape, and nothing on the page tells them apart.
 */
const TWINS: Record<string, string> = { '5': 'S', S: '5', '8': 'B', B: '8', '2': 'Z', Z: '2', '6': 'G', G: '6' };
const WIDE = 12;
const TALL = 18;
type Shape = Float32Array;

/** Words in which a digit can only be a digit, and a letter only a letter. */
const DIGITS = /^[$(]?\d[\d,]*(?:\.\d+)?\)?$|^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/;
const LETTERS = /^[A-Z]{2,}[.,:]?$|^[A-Z][a-z]{2,}[.,:]?$/;

/** The ink of each sign of a word, in one size. Null when signs touch each other. */
function shapesOf({ width, height, data }: Gray, token: Token): Shape[] | null {
  const box = placeOf([token]);
  const [x0, y0, x1, y1] = [Math.max(0, Math.floor(box[0]) - 2), Math.max(0, Math.floor(box[1]) - 2), Math.min(width, Math.ceil(box[2]) + 2), Math.min(height, Math.ceil(box[3]) + 2)];
  const ink = (x: number, y: number) => data[y * width + x]! < 140;
  const columns: [number, number][] = [];
  for (let x = x0, from = -1; x <= x1; x++) {
    let some = 0;
    if (x < x1) for (let y = y0; y < y1; y++) if (ink(x, y)) some++;
    if (some > 1 && from < 0) from = x;
    if (some <= 1 && from >= 0) {
      columns.push([from, x]);
      from = -1;
    }
  }
  // The thin foot of a 1 can be lost in a scan, and then it stands there in two pieces. The closest pieces belong together.
  const usual = columns.map(([from, to]) => to - from).sort((a, b) => a - b)[columns.length >> 1] ?? 0;
  while (columns.length > token.text.length) {
    let at = 0;
    for (let i = 1; i < columns.length - 1; i++) if (columns[i + 1]![0] - columns[i]![1] < columns[at + 1]![0] - columns[at]![1]) at = i;
    const joined: [number, number] = [columns[at]![0], columns[at + 1]![1]];
    if (joined[1] - joined[0] > usual * 1.5) return null;
    columns.splice(at, 2, joined);
  }
  if (columns.length !== token.text.length) return null;
  return columns.map(([left, right]) => {
    let top = y1;
    let bottom = y0;
    for (let y = y0; y < y1; y++) for (let x = left; x < right; x++) if (ink(x, y)) { top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
    const shape = new Float32Array(WIDE * TALL);
    for (let j = 0; j < TALL; j++) {
      for (let i = 0; i < WIDE; i++) {
        const [a, b] = [left + (i * (right - left)) / WIDE, left + ((i + 1) * (right - left)) / WIDE];
        const [c, d] = [top + (j * (bottom - top)) / TALL, top + ((j + 1) * (bottom - top)) / TALL];
        let sum = 0;
        let count = 0;
        for (let y = Math.floor(c); y < Math.max(Math.floor(c) + 1, d); y++) for (let x = Math.floor(a); x < Math.max(Math.floor(a) + 1, b); x++) { sum += 255 - (data[Math.min(height - 1, y) * width + Math.min(width - 1, x)] ?? 255); count++; }
        shape[j * WIDE + i] = sum / count / 255;
      }
    }
    return shape;
  });
}

const apart = (a: Shape, b: Shape) => a.reduce((sum, ink, i) => sum + Math.abs(ink - b[i]!), 0) / a.length;
/** How far a sign is from the three most similar ones. */
function distance(shape: Shape, others: Shape[]): number {
  const nearest = others.map((o) => apart(shape, o)).sort((a, b) => a - b).slice(0, 3);
  return nearest.reduce((sum, d) => sum + d, 0) / nearest.length;
}

/**
 * Compares the signs of a code with the same page: does this 5 look like the 5 in the amounts, or like the S in the words? Gives the
 * smallest ratio of both distances. Far below 1 means that it looks like the other one. Null when the page has nothing to compare with.
 */
export function likeItsTwin(picture: Gray, all: Token[], code: Token[]): number | null {
  const wanted = new Set(code.flatMap((t) => [...t.text].filter((c) => TWINS[c]).flatMap((c) => [c, TWINS[c]!])));
  if (!wanted.size) return null;
  const size = Math.max(...code.map((t) => t.size));
  const known = new Map<string, Shape[]>();
  for (const token of all) {
    if (code.includes(token) || token.confidence < 0.8 || token.size < size * 0.7 || token.size > size * 1.4) continue;
    const kind = DIGITS.test(token.text) ? /\d/ : LETTERS.test(token.text) ? /[A-Z]/ : null;
    if (!kind || ![...token.text].some((c) => wanted.has(c) && kind.test(c))) continue;
    shapesOf(picture, token)?.forEach((shape, i) => {
      const sign = token.text[i]!;
      if (wanted.has(sign) && kind.test(sign)) known.set(sign, [...(known.get(sign) ?? []), shape]);
    });
  }
  let least: number | null = null;
  for (const token of code) {
    shapesOf(picture, token)?.forEach((shape, i) => {
      const [own, other] = [known.get(token.text[i]!), known.get(TWINS[token.text[i]!] ?? '')];
      if (!own || !other || own.length < 2) return;
      least = Math.min(least ?? Infinity, distance(shape, other) / Math.max(0.001, distance(shape, own)));
    });
  }
  return least;
}

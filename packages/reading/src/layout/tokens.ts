import type { Box, Word } from '../types.js';
import type { Piece, TextPage } from '../pages/pdf.js';

/** A word on the upright page, in points, whatever way the page was turned in the file. */
export interface Token {
  text: string;
  page: number;
  x: number;
  right: number;
  /** Baseline. */
  base: number;
  /** Size of the letters. */
  size: number;
  /** 1 for text from a PDF. */
  confidence: number;
  box: Box;
}

export interface PageTokens {
  page: number;
  width: number;
  height: number;
  tokens: Token[];
}

/** Rough width of a letter in most typefaces, as a share of its size. */
function breadth(letter: string): number {
  if (/[iljI.,:;'|!]/.test(letter)) return 0.26;
  if (/[ftr()[\]/\\-]/.test(letter)) return 0.33;
  if (/[mwMW@%]/.test(letter)) return 0.85;
  if (/[A-Z&#]/.test(letter)) return 0.69;
  if (letter === ' ') return 0.28;
  return 0.54;
}

/** Cuts a piece of text at its spaces and estimates where each word stands. */
function wordsOf(piece: Piece): { text: string; start: number; end: number }[] {
  const letters = [...piece.text];
  const widths = letters.map(breadth);
  const scale = piece.length / Math.max(0.01, widths.reduce((sum, w) => sum + w, 0));
  const words: { text: string; start: number; end: number }[] = [];
  let at = 0;
  let word: { text: string; start: number; end: number } | null = null;
  letters.forEach((letter, i) => {
    const next = at + widths[i]! * scale;
    if (/\s/.test(letter)) word = null;
    else if (word) {
      word.text += letter;
      word.end = next;
    } else words.push((word = { text: letter, start: at, end: next }));
    at = next;
  });
  return words;
}

const quarterOf = (angle: number) => ((Math.round(angle / 90) % 4) + 4) % 4;

/** Words of a PDF page that has its own text. */
export function tokensOfText(page: number, { width, height, pieces }: TextPage): PageTokens {
  // Most text runs one way. What runs another way is a watermark or a note in the margin.
  const votes = [0, 0, 0, 0];
  for (const piece of pieces) votes[quarterOf(piece.angle)]! += piece.text.length;
  const quarter = votes.indexOf(Math.max(...votes));
  const sideways = quarter % 2 === 1;
  const upright = ([x, y]: [number, number]): [number, number] =>
    quarter === 0 ? [x, y] : quarter === 1 ? [y, width - x] : quarter === 2 ? [width - x, height - y] : [height - y, x];
  const shown = ([x, y]: [number, number]): [number, number] =>
    quarter === 0 ? [x, y] : quarter === 1 ? [width - y, x] : quarter === 2 ? [width - x, height - y] : [y, height - x];

  const tokens: Token[] = [];
  for (const piece of pieces) {
    const lean = ((piece.angle - quarter * 90 + 540) % 360) - 180;
    if (Math.abs(lean) > 3) continue;
    const [x, base] = upright([piece.x, piece.y]);
    for (const word of wordsOf(piece)) {
      const left = x + word.start;
      const right = x + word.end;
      const a = shown([left, base - piece.size * 0.78]);
      const b = shown([right, base + piece.size * 0.22]);
      const box = boxOf(page, [a, b], width, height);
      if (!box) continue;
      tokens.push({ text: word.text, page, x: left, right, base, size: piece.size, confidence: 1, box });
    }
  }
  return { page, width: sideways ? height : width, height: sideways ? width : height, tokens: glue(tokens) };
}

/** The smallest box around some points, or null when it lies outside of the page. */
export function boxOf(page: number, points: [number, number][], width: number, height: number): Box | null {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const xs = points.map(([x]) => x / width);
  const ys = points.map(([, y]) => y / height);
  const [x0, x1] = [clamp(Math.min(...xs)), clamp(Math.max(...xs))];
  const [y0, y1] = [clamp(Math.min(...ys)), clamp(Math.max(...ys))];
  return x1 > x0 && y1 > y0 ? { page, x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export function unite(boxes: Box[]): Box | undefined {
  const first = boxes[0];
  if (!first) return undefined;
  const same = boxes.filter((box) => box.page === first.page);
  const x = Math.min(...same.map((b) => b.x));
  const y = Math.min(...same.map((b) => b.y));
  return { page: first.page, x, y, w: Math.max(...same.map((b) => b.x + b.w)) - x, h: Math.max(...same.map((b) => b.y + b.h)) - y };
}

/** Puts words together that the PDF drew in several parts. */
function glue(tokens: Token[]): Token[] {
  const sorted = [...tokens].sort((a, b) => a.base - b.base || a.x - b.x);
  const out: Token[] = [];
  for (const token of sorted) {
    let before: Token | undefined;
    let twin = false;
    // Sorted from top to bottom, so only the last few words can stand on the same line.
    for (let i = out.length - 1; i >= 0 && token.base - out[i]!.base < 1 && out.length - i < 200; i--) {
      const other = out[i]!;
      const gap = token.x - other.right;
      if (!before && Math.abs(other.base - token.base) < 0.5 && Math.abs(other.size - token.size) < 0.5 && gap < token.size * 0.09 && gap > -token.size * 0.15) before = other;
      // The same word twice in one place is bold text drawn by hand.
      if (other.text === token.text && Math.abs(other.x - token.x) < 1) twin = true;
    }
    if (twin) continue;
    if (before) {
      before.text += token.text;
      before.right = token.right;
      before.box = unite([before.box, token.box])!;
    } else out.push({ ...token });
  }
  return out;
}

/** Letter size and baseline from the tight box around a word, by the letters in it. Null for marks without letters. */
export function stanceOf(text: string, top: number, bottom: number): { size: number; base: number } | null {
  const high = /[A-Z0-9bdfhklit$()[\]|/%&#@]/.test(text);
  if (!high && !/[a-z]/.test(text)) return null;
  // How far the deepest letter hangs below the baseline, as a share of the letter size.
  const depth = /[gjpqy()[\]|@]/.test(text) ? 0.21 : /[,;]/.test(text) ? 0.14 : /\$/.test(text) ? 0.1 : 0;
  const size = (bottom - top) / ((high ? 0.72 : 0.53) + depth);
  return { size, base: bottom - size * depth };
}

export const lengthOf = (text: string) => [...text].reduce((sum, letter) => sum + breadth(letter), 0);

export const wordOf = (token: Token, recognized: boolean): Word => ({
  text: token.text,
  page: token.page,
  box: token.box,
  ...(recognized ? { confidence: token.confidence } : {}),
});

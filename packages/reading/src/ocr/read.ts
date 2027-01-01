import { limits } from '../limits.js';
import { boxOf, stanceOf, type PageTokens, type Token } from '../layout/tokens.js';
import type { Gray } from '../pages/gray.js';
import { evenOut, middleOf, withoutRules, withoutSpecks } from './clean.js';
import type { Engine, RawWord } from './engine.js';
import { merge, type SettledWord } from './merge.js';
import { adjust, slantOf, turn, type Quarter } from './turn.js';
import { unreadSpots } from './unread.js';

/** Tesseract reads best when letters are about this fine. */
const DPI = 300;
const POINTS = 72 / DPI;

export interface Picture {
  /** The page after cleaning, straightening and turning. */
  straight: Gray;
  tokens: PageTokens;
  /** From 0 to 1, how well the page could be read. */
  quality: number;
}

interface Pose {
  quarter: Quarter;
  degrees: number;
  scale: number;
}

/** Reads one page from its picture. `twice` takes double the time and tells much better what is unsure. */
export async function readPicture(engine: Engine, page: number, source: Gray, dpi: number, twice: boolean): Promise<Picture> {
  const slant = slantOf(withoutRules(evenOut(withoutSpecks(source), dpi), dpi), dpi);
  const paper = middleOf(source.data);
  let pose: Pose = {
    quarter: slant.sideways ? 90 : 0,
    // A turned page leans the other way.
    degrees: slant.sideways ? slant.degrees : -slant.degrees,
    scale: fitted(source, DPI / dpi),
  };
  let straight = pictureOf(source, pose, paper);
  let words = await engine.words(straight, 'scattered', DPI);
  let quality = qualityOf(words);

  if (quality < 0.72) {
    // Maybe it stands on its head.
    const other = turn(straight, 180);
    const again = await engine.words(other, 'scattered', DPI);
    if (qualityOf(again) > quality + 0.04) {
      pose = { ...pose, quarter: ((pose.quarter + 180) % 360) as Quarter };
      [straight, words, quality] = [other, again, qualityOf(again)];
    }
  }
  const size = letterSize(words);
  if (size && (size < 19 || size > 95)) {
    // The resolution in the file was wrong, as for photos.
    const scale = fitted(source, pose.scale * (38 / size));
    if (Math.abs(scale / pose.scale - 1) > 0.15) {
      const next = { ...pose, scale };
      const other = pictureOf(source, next, paper);
      const again = await engine.words(other, 'scattered', DPI);
      if (qualityOf(again) * again.length >= quality * words.length * 0.9) [pose, straight, words, quality] = [next, other, again, qualityOf(again)];
    }
  }
  let settled: SettledWord[] = words.map((w) => ({ ...w, confidence: w.confidence * 0.9 }));
  if (twice && words.length) {
    const bare = withoutRules(straight, DPI);
    settled = merge(words, await engine.words(bare, 'page', DPI));
    await askAgain(engine, straight, settled);
    await readRest(engine, bare, settled);
  }
  return { straight, quality, tokens: toTokens(page, settled, straight, source, pose) };
}

const fitted = ({ width, height }: Gray, scale: number) => Math.min(scale, Math.sqrt(limits.workPixels / (width * height)));

/** Specks go before the picture is enlarged, while they are still single pixels. */
const pictureOf = (source: Gray, { quarter, degrees, scale }: Pose, paper: number) =>
  evenOut(adjust(withoutSpecks(turn(source, quarter)), Math.abs(scale - 1) < 0.04 ? 1 : scale, degrees, paper), DPI);

/** Mean confidence, counting only what looks like words and numbers. */
function qualityOf(words: RawWord[]): number {
  let sum = 0;
  let weight = 0;
  for (const word of words) {
    const letters = word.text.replace(/[^a-z0-9]/gi, '').length;
    if (letters < 2) continue;
    sum += word.confidence * letters;
    weight += letters;
  }
  return weight ? sum / weight : 0;
}

/** Usual height of a line of text in pixels. */
function letterSize(words: RawWord[]): number | null {
  const sizes = words.filter((w) => w.confidence > 0.5 && /[a-z0-9]{2}/i.test(w.text)).map((w) => w.row).sort((a, b) => a - b);
  return sizes.length >= 8 ? sizes[sizes.length >> 1]! : null;
}

/** A third, closer look at words on which the two readings differ. */
async function askAgain(engine: Engine, straight: Gray, words: SettledWord[]): Promise<void> {
  const disputed = words.filter((w) => w.rival !== undefined && /\w{2}|\d/.test(w.text + w.rival)).slice(0, 40);
  for (const word of disputed) {
    const text = await lookAt(engine, straight, word.x0, word.y0, word.x1, word.y1);
    if (!text) continue;
    if (text.text === word.text) word.confidence = Math.min(0.9, word.confidence / 0.62);
    else if (text.text === word.rival) {
      word.text = text.text;
      word.confidence = Math.min(0.84, text.confidence);
    }
  }
}

/** Looks at ink that neither reading reported, such as a single digit in a column. */
async function readRest(engine: Engine, bare: Gray, words: SettledWord[]): Promise<void> {
  const usual = letterSize(words);
  if (!usual) return;
  const spots = unreadSpots(bare, words, usual);
  // Very many spots are a picture or a pattern, not text.
  if (spots.length > 60) return;
  for (const spot of spots) {
    const narrow = spot.x1 - spot.x0 < (spot.y1 - spot.y0) * 1.1;
    const text = (narrow ? await lookAt(engine, bare, spot.x0, spot.y0, spot.x1, spot.y1, 'letter') : null) ?? (await lookAt(engine, bare, spot.x0, spot.y0, spot.x1, spot.y1));
    if (!text || text.confidence < 0.5 || !/^[a-z0-9$#%&.,()/-]+$/i.test(text.text) || !/[a-z0-9]/i.test(text.text)) continue;
    words.push({ text: text.text, confidence: Math.min(0.85, text.confidence), ...spot, base: spot.y1, row: usual });
  }
}

/** Reads a small part of the page as one line, larger than before. */
export async function lookAt(engine: Engine, { width, height, data }: Gray, x0: number, y0: number, x1: number, y1: number, mode: 'line' | 'letter' = 'line'): Promise<{ text: string; confidence: number } | null> {
  const pad = Math.round((y1 - y0) * 0.35) + 6;
  const left = Math.max(0, Math.floor(x0 - pad));
  const top = Math.max(0, Math.floor(y0 - pad));
  const right = Math.min(width, Math.ceil(x1 + pad));
  const bottom = Math.min(height, Math.ceil(y1 + pad));
  if (right - left < 4 || bottom - top < 4) return null;
  // White paper all around, so that nothing touches the border.
  const margin = 12;
  const cut: Gray = { width: right - left + 2 * margin, height: bottom - top + 2 * margin, data: new Uint8Array((right - left + 2 * margin) * (bottom - top + 2 * margin)).fill(255) };
  for (let y = top; y < bottom; y++) cut.data.set(data.subarray(y * width + left, y * width + right), (y - top + margin) * cut.width + margin);
  const words = await engine.words(adjust(cut, 1.35, 0), mode, DPI * 1.35);
  if (!words.length) return null;
  return { text: words.map((w) => w.text).join(' '), confidence: Math.min(...words.map((w) => w.confidence)) };
}

function toTokens(page: number, words: SettledWord[], straight: Gray, source: Gray, { quarter, degrees, scale }: Pose): PageTokens {
  const swap = quarter % 180 !== 0;
  const [tw, th] = swap ? [source.height, source.width] : [source.width, source.height];
  const real = Math.abs(scale - 1) < 0.04 ? 1 : scale;
  const angle = (-degrees * Math.PI) / 180;
  /** From the straightened picture back to the page as it was sent. */
  const back = (x: number, y: number): [number, number] => {
    const dx = (x - straight.width / 2) / real;
    const dy = (y - straight.height / 2) / real;
    const u = dx * Math.cos(angle) - dy * Math.sin(angle) + tw / 2;
    const v = dx * Math.sin(angle) + dy * Math.cos(angle) + th / 2;
    switch (quarter) {
      case 0: return [u, v];
      case 90: return [v, source.height - u];
      case 180: return [source.width - u, source.height - v];
      case 270: return [source.width - v, u];
    }
  };
  const tokens: Token[] = [];
  const usual = letterSize(words) ?? 40;
  for (const found of words) {
    const word = stance(found).size > usual * 1.3 ? tightened(straight, found) : found;
    const corners = [back(word.x0, word.y0), back(word.x1, word.y0), back(word.x0, word.y1), back(word.x1, word.y1)];
    const box = boxOf(page, corners, source.width, source.height);
    if (!box) continue;
    const { size, base } = stance(word);
    const common = { page, base: base * POINTS, size: Math.max(4, size * POINTS), confidence: Math.round(word.confidence * 100) / 100 };
    // A line between two columns can look like a letter: "58|LBR-248".
    const parts = /^(.*[a-z0-9])[|[\]]+([a-z0-9$].*)$/i.exec(word.text);
    if (parts) {
      const border = word.x0 + ((word.x1 - word.x0) * (parts[1]!.length + 0.5)) / (parts[1]!.length + parts[2]!.length + 1);
      const share = (border - word.x0) / (word.x1 - word.x0);
      tokens.push({ ...common, text: parts[1]!, x: word.x0 * POINTS, right: (border - 2) * POINTS, box: { ...box, w: box.w * share } });
      tokens.push({ ...common, text: parts[2]!, x: (border + 2) * POINTS, right: word.x1 * POINTS, box: { ...box, x: box.x + box.w * share, w: box.w * (1 - share) } });
      continue;
    }
    tokens.push({ ...common, text: word.text, x: word.x0 * POINTS, right: word.x1 * POINTS, box });
  }
  return { page, width: straight.width * POINTS, height: straight.height * POINTS, tokens };
}

/** Takes specks and remains of lines out of the box of a word. */
function tightened({ width, data }: Gray, word: SettledWord): SettledWord {
  const least = Math.max(3, (word.x1 - word.x0) * 0.04);
  let best = { from: word.y0, to: word.y0 };
  let run = { from: -1, to: -1 };
  for (let y = word.y0; y < word.y1; y++) {
    let ink = 0;
    for (let x = word.x0; x < word.x1; x++) if (data[y * width + x]! < 140) ink++;
    if (ink < least) continue;
    run = run.from >= 0 && y - run.to <= 3 ? { from: run.from, to: y } : { from: y, to: y };
    if (run.to - run.from > best.to - best.from) best = run;
  }
  return best.to - best.from > 8 ? { ...word, y0: best.from, y1: best.to + 1 } : word;
}

const stance = (word: SettledWord) => stanceOf(word.text, word.y0, word.y1) ?? { size: word.row, base: word.base };

/** The part of a straightened picture where some words stand. */
export const placeOf = (tokens: Token[]): [number, number, number, number] => [
  Math.min(...tokens.map((t) => t.x)) / POINTS,
  Math.min(...tokens.map((t) => t.base - t.size * 0.75)) / POINTS,
  Math.max(...tokens.map((t) => t.right)) / POINTS,
  Math.max(...tokens.map((t) => t.base + t.size * 0.2)) / POINTS,
];

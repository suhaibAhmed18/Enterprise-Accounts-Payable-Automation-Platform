import type { Gray } from '../pages/gray.js';
import type { Engine, Mode, RawWord } from './engine.js';
import type { SettledWord } from './merge.js';
import { adjust } from './turn.js';
import { unreadSpots, type Spot } from './unread.js';

interface Look {
  text: string;
  confidence: number;
}

/** Below this the recognizer only guesses, and its guess says nothing about the word. */
const CLEAR = 0.5;

/** Usual height of a line of text in pixels. */
export function letterSize(words: RawWord[]): number | null {
  const sizes = words.filter((w) => w.confidence > 0.5 && /[a-z0-9]{2}/i.test(w.text)).map((w) => w.row).sort((a, b) => a - b);
  return sizes.length >= 8 ? sizes[sizes.length >> 1]! : null;
}

/** Reads a small part of the page on its own. */
async function lookAt(engine: Engine, { width, height, data }: Gray, { x0, y0, x1, y1 }: Spot, scale: number, mode: Mode = 'line'): Promise<Look | null> {
  const pad = Math.round((y1 - y0) * 0.35) + 6;
  const left = Math.max(0, Math.floor(x0 - pad));
  const top = Math.max(0, Math.floor(y0 - pad));
  const right = Math.min(width, Math.ceil(x1 + pad));
  const bottom = Math.min(height, Math.ceil(y1 + pad));
  if (right - left < 4 || bottom - top < 4) return null;
  // White paper all around, so that nothing touches the border.
  const margin = 12;
  const [wide, tall] = [right - left + 2 * margin, bottom - top + 2 * margin];
  const cut: Gray = { width: wide, height: tall, data: new Uint8Array(wide * tall).fill(255) };
  for (let y = top; y < bottom; y++) cut.data.set(data.subarray(y * width + left, y * width + right), (y - top + margin) * wide + margin);
  const words = await engine.words(adjust(cut, scale, 0), mode, 300 * scale);
  if (!words.length) return null;
  return { text: words.map((w) => w.text).join(' '), confidence: Math.min(...words.map((w) => w.confidence)) };
}

/** Three looks in different sizes, without those that saw nothing clear. One takes about 15 milliseconds. */
export async function looksAt(engine: Engine, page: Gray, spot: Spot): Promise<Look[]> {
  const looks: Look[] = [];
  for (const scale of [1, 0.8, 1.35]) {
    const look = await lookAt(engine, page, spot, scale);
    if (look && look.confidence > CLEAR) looks.push(look);
  }
  return looks;
}

/** Closer looks at words on which the two readings of the page differ. */
export async function askAgain(engine: Engine, page: Gray, words: SettledWord[]): Promise<void> {
  const disputed = words.filter((w) => w.rival !== undefined && /\w{2}|\d/.test(w.text + w.rival)).slice(0, 40);
  for (const word of disputed) {
    const looks = await looksAt(engine, page, word);
    const votes = (text: string) => looks.filter((l) => l.text === text).length;
    const [own, other] = [votes(word.text), votes(word.rival!)];
    if (own > other) word.confidence = Math.min(own > 1 ? 0.92 : 0.82, word.confidence / 0.62);
    else if (other > own) {
      word.text = word.rival!;
      word.confidence = other > 1 ? 0.86 : 0.7;
    }
  }
}

/** Looks at ink that neither reading reported, such as a single digit in a column. */
export async function readRest(engine: Engine, bare: Gray, words: SettledWord[]): Promise<void> {
  const usual = letterSize(words);
  if (!usual) return;
  const spots = unreadSpots(bare, words, usual);
  // Very many spots are a picture or a pattern, not text.
  if (spots.length > 60) return;
  for (const spot of spots) {
    const narrow = spot.x1 - spot.x0 < (spot.y1 - spot.y0) * 1.1;
    const look = (narrow ? await lookAt(engine, bare, spot, 1.35, 'letter') : null) ?? (await lookAt(engine, bare, spot, 1.35));
    if (!look || look.confidence < CLEAR || !/^[a-z0-9$#%&.,()/-]+$/i.test(look.text) || !/[a-z0-9]/i.test(look.text)) continue;
    words.push({ text: look.text, confidence: Math.min(0.85, look.confidence), ...spot, base: spot.y1, row: usual });
  }
}

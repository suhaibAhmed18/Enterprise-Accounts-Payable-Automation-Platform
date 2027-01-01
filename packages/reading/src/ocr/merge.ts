import type { RawWord } from './engine.js';

/** A word two readings had to agree on. */
export interface SettledWord extends RawWord {
  /** What the other reading saw here, when it differed. */
  rival?: string;
}

function touches(a: RawWord, b: RawWord): boolean {
  const wide = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  // Remains of a ruled line can stretch a box upward, so heights are compared with the lower one.
  const tall = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return wide > Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.5 && tall > Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.5;
}

const letters = (text: string) => text.replace(/[^a-z0-9]/gi, '');

/** Equal, or words without numbers that differ only in a mark. In numbers every dot matters. */
const same = (a: string, b: string) => a === b || (!/\d/.test(a) && letters(a).length > 1 && letters(a) === letters(b));

/** One number with its dot, maybe with a unit behind it: "1,506.56" or "14.910/ea". */
const isAmount = (text: string) => /^[$(-]{0,3}\d[\d,]*[.,]?\d*(?:\/?[a-z]{1,4})?[)-]?$/i.test(text);

/** Two sightings of one word leave little doubt. */
const together = (a: number, b: number) => Math.min(0.99, 1 - (1 - a) * (1 - b) * 0.6);

/** Scratches and the remains of ruled lines. */
const isDirt = (word: RawWord) => /^[.,'`|_~\u2014\u2013\u2018\u2019:;[\]\\*"\u00b0]+$/.test(word.text) || (/^[^a-z0-9$#%&@]+$/i.test(word.text) && word.confidence < 0.75) || word.confidence < 0.12;

/** Tesseract can report one place twice when it cuts the page into blocks that overlap. */
function once(words: RawWord[]): RawWord[] {
  const kept: RawWord[] = [];
  for (const word of [...words].sort((a, b) => b.confidence - a.confidence)) {
    const twin = kept.some((w) => Math.min(w.x1, word.x1) - Math.max(w.x0, word.x0) > 0.7 * Math.max(w.x1 - w.x0, word.x1 - word.x0) && Math.min(w.y1, word.y1) - Math.max(w.y0, word.y0) > 0.6 * Math.min(w.y1 - w.y0, word.y1 - word.y0));
    if (!twin) kept.push(word);
  }
  return kept;
}

/** Puts a number together that fell apart at its dot: "1,506" "." "56". */
function joinNumbers(words: RawWord[]): RawWord[] {
  const out: RawWord[] = [];
  for (const word of [...words].sort((a, b) => a.x0 - b.x0)) {
    const before = out.findLast((w) => Math.abs(w.base - word.base) < w.row * 0.25 && w.x1 <= word.x0 + 2 && word.x0 - w.x1 < Math.max(w.row, word.row) * (/[.,]$/.test(w.text) || /^[.,]/.test(word.text) ? 0.8 : 0.5));
    const number = before && ((/^[$(-]{0,3}[\d,]*\d$/.test(before.text) && /^[.,]\d*(?:\/?[a-z]{1,4})?[)-]?$/i.test(word.text)) || (/^[$(-]{0,3}[\d,]*\d[.,]$/.test(before.text) && /^\d{1,4}(?:\/?[a-z]{1,4})?[)-]?$/i.test(word.text)));
    if (before && number) {
      Object.assign(before, { text: before.text + word.text, x1: word.x1, y0: Math.min(before.y0, word.y0), y1: Math.max(before.y1, word.y1), confidence: word.text.length === 1 ? before.confidence : Math.min(before.confidence, word.confidence) });
    } else out.push({ ...word });
  }
  return out;
}

/**
 * Puts two readings of one page together. Where they agree the word is surer than in either of them;
 * where they differ the surer one stays, with little confidence and the other one noted.
 */
export function merge(first: RawWord[], second: RawWord[]): SettledWord[] {
  const a = once(joinNumbers(first).filter((w) => !isDirt(w)));
  const b = once(joinNumbers(second).filter((w) => !isDirt(w)));
  const used = new Set<RawWord>();
  const out: SettledWord[] = [];
  const near = index(b);
  for (const word of a) {
    if (!word.confidence) continue;
    const others = near(word).filter((other) => !used.has(other) && touches(word, other)).sort((x, y) => x.x0 - y.x0);
    if (!others.length) {
      out.push({ ...word, confidence: word.confidence * 0.86 });
      continue;
    }
    const other = others[0]!;
    if (others.length === 1 && same(word.text, other.text)) {
      used.add(other);
      const { x0, x1, y0, y1 } = other.y1 - other.y0 < word.y1 - word.y0 ? other : word;
      out.push({ ...word, x0, x1, y0, y1, confidence: together(word.confidence, other.confidence) });
      continue;
    }
    if (others.length > 1) {
      others.forEach((o) => used.add(o));
      const least = Math.min(...others.map((o) => o.confidence));
      const agree = letters(word.text) === letters(others.map((o) => o.text).join(''));
      // "1,506.56" in one piece is right, "58|LBR-248" in one piece is two columns.
      if (agree && isAmount(word.text)) out.push({ ...word, confidence: together(word.confidence, least) });
      else if (agree || least > word.confidence) out.push(...others.map((o) => ({ ...o, confidence: agree ? together(o.confidence, word.confidence) : o.confidence * 0.62 })));
      else out.push({ ...word, confidence: word.confidence * 0.62, rival: others.map((o) => o.text).join('') });
      continue;
    }
    // One word here may be several words there, which the next ones will show.
    const parts = a.filter((w) => w !== word && !used.has(other) && w.confidence > 0 && touches(w, other));
    if (parts.length) {
      const joined = [word, ...parts].sort((x, y) => x.x0 - y.x0).map((w) => w.text).join('');
      const agree = letters(joined) === letters(other.text);
      if (agree && isAmount(other.text)) {
        used.add(other);
        parts.forEach((part) => (part.confidence = 0));
        out.push({ ...other, confidence: together(word.confidence, other.confidence) });
        continue;
      }
      out.push({ ...word, confidence: agree ? together(word.confidence, other.confidence) : word.confidence * 0.7, ...(agree ? {} : { rival: other.text }) });
      continue;
    }
    used.add(other);
    // "45" beside "1.45": the longer one saw more of the same ink.
    const [long, short] = word.x1 - word.x0 > other.x1 - other.x0 ? [word, other] : [other, word];
    if (long.x1 - long.x0 > (short.x1 - short.x0) * 1.25 && long.text.includes(short.text) && long.confidence > 0.5) {
      out.push({ ...long, confidence: long.confidence * 0.94 });
      continue;
    }
    const [best, rest] = word.confidence >= other.confidence ? [word, other] : [other, word];
    out.push({ ...best, confidence: best.confidence * 0.62, rival: rest.text });
  }
  const covered = index(out);
  for (const word of b) {
    if (!used.has(word) && word.confidence > 0.4 && !covered(word).some((other) => touches(word, other))) out.push({ ...word, confidence: word.confidence * 0.86 });
  }
  return out;
}

/** Words by their height on the page, to find neighbors quickly. */
function index(words: RawWord[]): (word: RawWord) => RawWord[] {
  const size = 64;
  const bands = new Map<number, RawWord[]>();
  for (const word of words) {
    for (let band = Math.floor(word.y0 / size); band <= Math.floor(word.y1 / size); band++) bands.set(band, [...(bands.get(band) ?? []), word]);
  }
  return (word) => {
    const found = new Set<RawWord>();
    for (let band = Math.floor(word.y0 / size); band <= Math.floor(word.y1 / size); band++) for (const other of bands.get(band) ?? []) found.add(other);
    return [...found];
  };
}

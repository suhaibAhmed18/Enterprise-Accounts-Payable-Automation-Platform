import { PDFDocument } from 'pdf-lib';
import type { FileType } from './files.js';
import { Problem } from './problem.js';

const TOGETHER = 2;
/** More than that and somebody is only clicking through. The oldest one is not looked at any more. */
const EACH = 3;
interface Turn { who: string; go: () => void; drop: (why: Error) => void }
const waiting: Turn[] = [];
const busy = new Set<string>();
const next = (): void => {
  while (busy.size < TOGETHER) {
    const at = waiting.findIndex((t) => !busy.has(t.who));
    if (at < 0) return;
    const [turn] = waiting.splice(at, 1);
    busy.add(turn!.who);
    turn!.go();
  }
};
/** A large scan needs a few hundred megabytes for a moment, so pages are made one after the other, and nobody gets two turns at once. */
async function inTurn<T>(who: string, left: AbortSignal, work: () => Promise<T>): Promise<T> {
  await new Promise<void>((go, drop) => {
    const turn = { who, go, drop };
    const leave = () => { const at = waiting.indexOf(turn); if (at >= 0) { waiting.splice(at, 1); drop(new Problem(409, 'page', 'This page was left.')); } };
    if (left.aborted) return drop(new Problem(409, 'page', 'This page was left.'));
    const own = waiting.filter((t) => t.who === who);
    if (own.length >= EACH) { waiting.splice(waiting.indexOf(own[0]!), 1); own[0]!.drop(new Problem(409, 'page', 'You opened other pages in the meantime. Open this one again.')); }
    left.addEventListener('abort', leave, { once: true });
    waiting.push(turn);
    next();
  });
  try {
    return await work();
  } finally {
    busy.delete(who);
    next();
  }
}

/**
 * Puts a picture or a scan on PDF pages, so that one viewer shows everything. PDFs stay as they are. Files of strangers are only opened
 * in the thread of the reading engine, which has limits for time and memory. The file is fetched when it is its turn.
 */
export async function asPdf(fetch: () => Promise<Buffer>, type: FileType, who: string, left: AbortSignal): Promise<Uint8Array> {
  if (type === 'application/pdf') return fetch();
  const { pagesOf, ReadingError } = await import('@apex/reading');
  const pages = await inTurn(who, left, async () => pagesOf(await fetch(), type, { signal: left })).catch((err: unknown) => {
    throw err instanceof ReadingError ? new Problem(422, 'page', err.message) : err;
  });
  const doc = await PDFDocument.create();
  for (const { width: w, height: h, jpeg } of pages) {
    // As wide as a letter page, whatever the camera thought.
    const width = 612;
    const height = (h / w) * width;
    doc.addPage([width, height]).drawImage(await doc.embedJpg(jpeg), { x: 0, y: 0, width, height });
  }
  return doc.save();
}

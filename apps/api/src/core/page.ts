import { PDFDocument } from 'pdf-lib';
import type { FileType } from './files.js';
import { Problem } from './problem.js';

const TOGETHER = 2;
let busy = 0;
const waiting: (() => void)[] = [];
/** A large scan needs a few hundred megabytes for a moment, so the others wait for their turn. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (busy >= TOGETHER) await new Promise<void>((go) => waiting.push(go));
  else busy++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else busy--;
  }
}

/**
 * Puts a picture or a scan on PDF pages, so that one viewer shows everything. PDFs stay as they are. Files of strangers are only opened
 * in the thread of the reading engine, which has limits for time and memory.
 */
export async function asPdf(bytes: Buffer, type: FileType): Promise<Uint8Array> {
  if (type === 'application/pdf') return bytes;
  const { pagesOf, ReadingError } = await import('@apex/reading');
  const pages = await inTurn(() => pagesOf(bytes, type)).catch((err: unknown) => {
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

import { ReadingError } from '../errors.js';
import { limits } from '../limits.js';
import type { FileType } from '../types.js';

const NAMES: Record<FileType, string> = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/tiff': 'TIFF' };

/** What the first bytes say a file is, whatever its name claims. */
export function kindOfFile(file: Uint8Array): FileType | null {
  const starts = (...bytes: number[]) => bytes.every((byte, i) => file[i] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x49, 0x49, 0x2a, 0x00) || starts(0x4d, 0x4d, 0x00, 0x2a)) return 'image/tiff';
  // Some programs write a few bytes of their own in front of a PDF.
  const head = String.fromCharCode(...file.subarray(0, 1024));
  return head.includes('%PDF-') ? 'application/pdf' : null;
}

/** Turns away what does not need to be opened to know that it cannot be read. */
export function checkFile(file: Uint8Array, type: FileType): void {
  if (!(type in NAMES)) throw new ReadingError('unsupported', 'This kind of file cannot be read. Send a PDF, PNG, JPG or TIFF file.');
  if (!file.length) throw new ReadingError('damaged', 'This file is empty. Ask the sender for a new copy.');
  if (file.length > limits.fileBytes) throw new ReadingError('too_large', `This file is larger than ${limits.fileBytes / 1024 / 1024} MB. Ask the sender for a smaller copy.`);
  const kind = kindOfFile(file);
  if (kind === type) return;
  if (kind) throw new ReadingError('unsupported', `This file is called a ${NAMES[type]}, but it is a ${NAMES[kind]}. Rename it and send it again.`);
  throw new ReadingError('damaged', `This file is not a readable ${NAMES[type]}. Ask the sender for a new copy.`);
}

export interface PictureFacts {
  width: number;
  height: number;
  /** As the file says, which is often wrong for photos. */
  dpi: number | null;
}

/** Reads the size from the head of a PNG or JPG, before any memory is spent on it. */
export function pictureFacts(file: Uint8Array, type: 'image/png' | 'image/jpeg'): PictureFacts {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  try {
    return type === 'image/png' ? pngFacts(view) : jpegFacts(view);
  } catch (error) {
    if (error instanceof ReadingError) throw error;
    throw new ReadingError('damaged', 'This picture is damaged and cannot be opened. Ask the sender for a new copy.');
  }
}

function pngFacts(view: DataView): PictureFacts {
  const facts: PictureFacts = { width: view.getUint32(16), height: view.getUint32(20), dpi: null };
  for (let at = 33; at + 12 < view.byteLength; ) {
    const length = view.getUint32(at);
    const name = view.getUint32(at + 4);
    if (name === 0x70485973 && view.getUint8(at + 16) === 1) facts.dpi = view.getUint32(at + 8) * 0.0254;
    if (name === 0x49444154) break;
    at += length + 12;
  }
  return facts;
}

function jpegFacts(view: DataView): PictureFacts {
  let dpi: number | null = null;
  for (let at = 2; ; ) {
    if (view.getUint8(at) !== 0xff) {
      at++;
      continue;
    }
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    const length = view.getUint16(at + 2);
    if (marker === 0xe0 && view.getUint32(at + 4) === 0x4a464946) {
      const unit = view.getUint8(at + 11);
      const density = view.getUint16(at + 12);
      if (unit === 1) dpi = density;
      if (unit === 2) dpi = density * 2.54;
    }
    // Every start-of-frame marker holds the size; c4, c8 and cc are something else.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), dpi };
    }
    at += 2 + length;
  }
}

export function checkSize(width: number, height: number): void {
  if (!width || !height) throw new ReadingError('damaged', 'This picture is damaged and cannot be opened. Ask the sender for a new copy.');
  if (width * height > limits.imagePixels || width > 30_000 || height > 30_000) {
    throw new ReadingError('too_large', `This picture is ${width} by ${height} pixels, which is too large to read. Scan it again at 300 dpi.`);
  }
}

/** The resolution, if it gives a page of a likely size; otherwise the one that would make it a letter page. */
export function likelyDpi(width: number, height: number, claimed: number | null): number {
  const [short, long] = width < height ? [width, height] : [height, width];
  if (claimed && short / claimed > 2 && short / claimed < 18 && long / claimed < 40) return claimed;
  return long / short > 1.9 ? short / 4 : Math.max(short / 8.5, long / 11);
}

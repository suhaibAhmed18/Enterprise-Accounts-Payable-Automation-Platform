import { inflateSync } from 'node:zlib';
import UTIF from 'utif2';
import { ReadingError } from '../errors.js';
import { limits } from '../limits.js';
import { checkSize, likelyDpi } from './check.js';
import { grayOfRgba, type Gray } from './gray.js';
import type { PagePicture } from './picture.js';
import { turn } from '../ocr/turn.js';

type Tags = Map<number, number[]>;

const TAG = { kind: 254, width: 256, height: 257, bits: 258, packing: 259, offsets: 273, orientation: 274, rowsPerStrip: 278, lengths: 279, xdpi: 282, ydpi: 283, unit: 296, tileOffsets: 324, tileLengths: 325 } as const;
/** Everything the decoder needs to unpack a page. Other tags can hide loops and are not passed on. */
const NEEDED = new Set([254, 256, 257, 258, 259, 262, 266, 273, 274, 277, 278, 279, 284, 292, 293, 317, 320, 322, 323, 324, 325, 338, 339, 347, 529, 530, 282, 283, 296]);
const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
/** None, fax in three kinds, LZW, both kinds of JPEG, both kinds of deflate, and PackBits. */
const PACKINGS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 32946, 32773]);

const damaged = () => new ReadingError('damaged', 'This TIFF is damaged and cannot be opened. Ask the sender for a new copy.');

/** A TIFF with its pages. The list of pages is read here, because a broken one can send a decoder around in circles. */
export class TiffFile {
  private readonly pages: Tags[] = [];
  private left = limits.tiffNumbers;

  constructor(private readonly file: Uint8Array, maxPages: number) {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const little = file[0] === 0x49;
    const seen = new Set<number>();
    try {
      for (let at = view.getUint32(4, little); at; ) {
        if (seen.has(at)) throw damaged();
        seen.add(at);
        // Small copies of pages count here too, because each list takes time.
        if (seen.size > maxPages * 3) throw new ReadingError('too_many_pages', `This file has more than ${maxPages} pages. Send only the pages of the invoice.`);
        const { tags, next } = readTags(view, at, little, (numbers) => { if ((this.left -= numbers) < 0) throw damaged(); });
        // A reduced copy of another page is no page of its own.
        if (tags.has(TAG.width) && !((tags.get(TAG.kind)?.[0] ?? 0) & 1)) this.pages.push(tags);
        if (this.pages.length > maxPages) throw new ReadingError('too_many_pages', `This file has more than ${maxPages} pages. Send only the pages of the invoice.`);
        at = next;
      }
    } catch (error) {
      throw error instanceof ReadingError ? error : damaged();
    }
    if (!this.pages.length) throw damaged();
  }

  get count(): number {
    return this.pages.length;
  }

  page(number: number): PagePicture {
    const tags = this.pages[number - 1]!;
    const one = (tag: number) => tags.get(tag)?.[0];
    const width = one(TAG.width) ?? 0;
    const height = one(TAG.height) ?? 0;
    checkSize(width, height);
    const packing = one(TAG.packing) ?? 1;
    if (!PACKINGS.has(packing)) throw new ReadingError('unsupported', 'This TIFF is saved in a way that cannot be read. Save it as a PDF and send it again.');
    // The decoder makes room for whatever these say, before it looks at the picture.
    const samples = one(277) ?? 1;
    const bits = Math.max(...(tags.get(TAG.bits) ?? [1]).slice(0, 8));
    if (samples > 5 || bits > 16) throw new ReadingError('unsupported', 'This TIFF is saved in a way that cannot be read. Save it as a PDF and send it again.');
    if ((width * height * samples * bits) / 8 > limits.tiffBytes) throw new ReadingError('too_large', `This picture is ${width} by ${height} pixels, which is too large to read. Scan it again at 300 dpi.`);
    if ((one(322) ?? 0) * (one(323) ?? 0) > Math.max(2048 * 2048, width * height * 2)) throw damaged();
    if (packing === 8 || packing === 32946) this.checkInflated(tags, width, height);

    const ifd = Object.fromEntries([...tags].map(([tag, values]) => [`t${tag}`, values])) as unknown as UTIF.IFD;
    const buffer = this.file.buffer.slice(this.file.byteOffset, this.file.byteOffset + this.file.byteLength) as ArrayBuffer;
    let gray: Gray;
    try {
      UTIF.decodeImage(buffer, ifd);
      gray = grayOfRgba(UTIF.toRGBA8(ifd), width, height);
    } catch {
      throw damaged();
    }
    const inch = one(TAG.unit) === 3 ? 2.54 : 1;
    const x = (one(TAG.xdpi) ?? 0) * inch;
    const y = (one(TAG.ydpi) ?? 0) * inch;
    // A fax has twice as many dots across as down.
    if (x && y && x / y > 1.4 && x / y < 2.6) gray = taller(gray, x / y);
    const orientation = one(TAG.orientation);
    if (orientation === 3) gray = turn(gray, 180);
    if (orientation === 6) gray = turn(gray, 90);
    if (orientation === 8) gray = turn(gray, 270);
    return { picture: gray, dpi: likelyDpi(gray.width, gray.height, x || null) };
  }

  /** A few bytes can unpack to gigabytes, so the size is tried out with a limit first. */
  private checkInflated(tags: Tags, width: number, height: number): void {
    const bytesPerPixel = Math.max(1, (tags.get(277)?.[0] ?? 1) * Math.ceil((tags.get(TAG.bits)?.[0] ?? 1) / 8));
    const offsets = tags.get(TAG.offsets) ?? tags.get(TAG.tileOffsets) ?? [];
    const lengths = tags.get(TAG.lengths) ?? tags.get(TAG.tileLengths) ?? [];
    let left = (width + 1024) * (height + 1024) * bytesPerPixel;
    offsets.forEach((offset, i) => {
      try {
        left -= inflateSync(this.file.subarray(offset, offset + (lengths[i] ?? 0)), { maxOutputLength: Math.max(1, left) }).length;
      } catch {
        throw damaged();
      }
    });
  }
}

function readTags(view: DataView, at: number, little: boolean, spend: (numbers: number) => void): { tags: Tags; next: number } {
  const count = view.getUint16(at, little);
  const tags: Tags = new Map();
  for (let i = 0; i < count; i++) {
    const entry = at + 2 + i * 12;
    const tag = view.getUint16(entry, little);
    const type = view.getUint16(entry + 2, little);
    const number = view.getUint32(entry + 4, little);
    const size = SIZES[type];
    if (!NEEDED.has(tag) || !size || tags.has(tag)) continue;
    if (number * size > view.byteLength) throw damaged();
    spend(number);
    const from = number * size <= 4 ? entry + 8 : view.getUint32(entry + 8, little);
    const values: number[] = [];
    for (let k = 0; k < number; k++) {
      const place = from + k * size;
      if (size === 1) values.push(view.getUint8(place));
      else if (type === 3) values.push(view.getUint16(place, little));
      else if (type === 4) values.push(view.getUint32(place, little));
      else values.push(view.getUint32(place, little) / Math.max(1, view.getUint32(place + 4, little)));
    }
    tags.set(tag, values);
  }
  return { tags, next: view.getUint32(at + 2 + count * 12, little) };
}

function taller({ width, height, data }: Gray, factor: number): Gray {
  const rows = Math.round(height * factor);
  const out = new Uint8Array(width * rows);
  for (let y = 0; y < rows; y++) {
    const place = Math.min(height - 1, y / factor);
    const above = Math.floor(place);
    const below = Math.min(height - 1, above + 1);
    const share = place - above;
    for (let x = 0; x < width; x++) out[y * width + x] = data[above * width + x]! * (1 - share) + data[below * width + x]! * share;
  }
  return { width, height: rows, data: out };
}

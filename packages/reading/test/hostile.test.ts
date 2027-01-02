import type { Worker } from 'node:worker_threads';
import { deflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { pagesOf, readInvoice, ReadingError, type FileType, type ReadOptions } from '@apex/reading';
import { Random } from '../accuracy/kit/random.js';
import { jpeg, png } from '../accuracy/kit/scan.js';
import { tiff } from '../accuracy/kit/tiff-writer.js';
import { PDF, sample } from './helpers.js';

const text = (content: string) => new Uint8Array(Buffer.from(content, 'latin1'));
const blank = (width: number, height: number) => ({ width, height, data: new Uint8Array(width * height).fill(255) });

async function failure(file: Uint8Array, type: FileType, options?: ReadOptions): Promise<ReadingError> {
  const error = await readInvoice(file, type, options).then(
    () => new Error('was read'),
    (e: unknown) => e as Error,
  );
  expect(error).toBeInstanceOf(ReadingError);
  // Written for people: a sentence, without words of programmers.
  expect(error.message).toMatch(/^[A-Z].*\.$/);
  expect(error.message).not.toMatch(/undefined|null|exception|worker|stack|\u2014/i);
  return error as ReadingError;
}

/** A PDF made by hand around some objects. */
function pdf(objects: (string | Buffer)[], trailer = ''): Uint8Array {
  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n')];
  const places: number[] = [];
  let at = parts[0]!.length;
  objects.forEach((object, i) => {
    places.push(at);
    const part = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(object) ? object : Buffer.from(object, 'latin1'), Buffer.from('\nendobj\n')]);
    parts.push(part);
    at += part.length;
  });
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${at}\n%%EOF`));
  return new Uint8Array(Buffer.concat(parts));
}
const stream = (data: Buffer, entries = '') => Buffer.concat([Buffer.from(`<< /Length ${data.length} ${entries} >>\nstream\n`), data, Buffer.from('\nendstream')]);

// Node tells about every thread that is started; one that has ended has the number -1.
const threads: Worker[] = [];
process.on('worker', (thread) => threads.push(thread));
afterEach(() => expect(threads.filter((thread) => thread.threadId !== -1)).toEqual([]));

describe('files that are not what they say', () => {
  it('names the real type', async () => {
    const error = await failure(png(blank(10, 10)), PDF);
    expect(error).toMatchObject({ code: 'unsupported', message: 'This file is called a PDF, but it is a PNG. Rename it and send it again.' });
  });
  it('refuses a type it does not know', async () => expect((await failure(text('PK'), 'application/zip' as FileType)).code).toBe('unsupported'));
  it.each([[PDF], ['image/png'], ['image/jpeg'], ['image/tiff']] as [FileType][])('refuses a web page sent as %s', async (type) => expect((await failure(text('<html>'), type)).code).toBe('damaged'));
  it('refuses an empty file', async () => expect((await failure(new Uint8Array(), PDF)).code).toBe('damaged'));
});

describe('damaged files', () => {
  it('a PDF that was cut off is read as far as it goes or refused', async () => {
    const { pdf: whole } = await sample('split-tax');
    expect((await failure(whole.slice(0, 300), PDF)).code).toBe('damaged');
  });
  it('a PDF without pages', async () => expect((await failure(pdf(['<< /Type /Catalog >>']), PDF)).code).toBe('damaged'));
  it.each([
    ['image/png', png(blank(400, 400))],
    ['image/jpeg', jpeg(blank(400, 400))],
    ['image/tiff', tiff([blank(400, 400)], 200)],
  ] as [FileType, Uint8Array][])('half of a %s', async (type, file) => {
    // Half a picture may still show something; then nothing may be claimed about it.
    const reading = await readInvoice(file.slice(0, Math.floor(file.length / 3)), type).catch((e: unknown) => e as ReadingError);
    if (reading instanceof Error) expect(reading).toMatchObject({ name: 'ReadingError', code: 'damaged' });
    else expect(reading.fields).toEqual({});
  });
  it('a TIFF whose pages point at each other', async () => {
    const file = Buffer.from(tiff([blank(40, 40), blank(40, 40)], 200, 'none'));
    const first = file.readUInt32LE(4);
    const count = file.readUInt16LE(first);
    const second = file.readUInt32LE(first + 2 + count * 12);
    file.writeUInt32LE(first, second + 2 + count * 12);
    expect((await failure(new Uint8Array(file), 'image/tiff')).code).toBe('damaged');
  });
  it('a TIFF of a few bytes that asks for gigabytes', async () => {
    const whole = Buffer.from(tiff([blank(100, 100)], 200, 'none'));
    const at = whole.readUInt32LE(4);
    const count = whole.readUInt16LE(at);
    /** The same picture, with other numbers in its list. */
    const changed = (...more: [tag: number, value: number][]) => {
      const list = new Map<number, Buffer>();
      for (let i = 0; i < count; i++) { const entry = whole.subarray(at + 2 + i * 12, at + 14 + i * 12); list.set(entry.readUInt16LE(0), Buffer.from(entry)); }
      for (const [tag, value] of more) { const e = Buffer.alloc(12); e.writeUInt16LE(tag, 0); e.writeUInt16LE(4, 2); e.writeUInt32LE(1, 4); e.writeUInt32LE(value, 8); list.set(tag, e); }
      const head = Buffer.from(whole);
      head.writeUInt32LE(whole.length, 4);
      const size = Buffer.alloc(2);
      size.writeUInt16LE(list.size);
      return new Uint8Array(Buffer.concat([head, size, ...[...list].sort(([a], [b]) => a - b).map(([, e]) => e), Buffer.alloc(4)]));
    };
    await expect(pagesOf(changed(), 'image/tiff')).resolves.toHaveLength(1);
    const before = process.memoryUsage.rss();
    for (const numbers of [[[322, 46_000], [323, 46_000], [324, 8], [325, 8]], [[277, 60_000]], [[258, 64]]] as [number, number][][]) await expect(pagesOf(changed(...numbers), 'image/tiff'), JSON.stringify(numbers)).rejects.toMatchObject({ name: 'ReadingError' });
    expect(process.memoryUsage.rss() - before).toBeLessThan(250 * 1024 * 1024);
  });
  it('a TIFF with endless lists', async () => {
    // Sixty thousand entries that all point to the same bytes.
    const entries = 60_000;
    const file = Buffer.alloc(8 + 2 + entries * 12 + 4);
    file.write('II*\0', 'latin1');
    file.writeUInt32LE(8, 4);
    file.writeUInt16LE(entries, 8);
    for (let i = 0; i < entries; i++) { const e = 10 + i * 12; file.writeUInt16LE(273, e); file.writeUInt16LE(4, e + 2); file.writeUInt32LE(150_000, e + 4); file.writeUInt32LE(10, e + 8); }
    const start = performance.now();
    await expect(pagesOf(new Uint8Array(file), 'image/tiff')).rejects.toMatchObject({ name: 'ReadingError' });
    // Many small copies, which are no pages of their own.
    const lists = 2000;
    const many = Buffer.alloc(8 + lists * 30);
    many.write('II*\0', 'latin1');
    many.writeUInt32LE(8, 4);
    for (let i = 0; i < lists; i++) { const at = 8 + i * 30; many.writeUInt16LE(2, at); many.writeUInt16LE(254, at + 2); many.writeUInt16LE(4, at + 4); many.writeUInt32LE(1, at + 6); many.writeUInt32LE(1, at + 10); many.writeUInt16LE(256, at + 14); many.writeUInt16LE(4, at + 16); many.writeUInt32LE(1, at + 18); many.writeUInt32LE(9, at + 22); many.writeUInt32LE(i + 1 < lists ? at + 30 : 0, at + 26); }
    await expect(pagesOf(new Uint8Array(many), 'image/tiff')).rejects.toMatchObject({ code: 'too_many_pages' });
    expect(performance.now() - start).toBeLessThan(8000);
  });
  it('survives files with random bytes changed', async () => {
    const { pdf: good } = await sample('receipt-roll');
    const random = new Random(5);
    const files: [Uint8Array, FileType][] = Array.from({ length: 12 }, (_, i) => {
      const [base, type] = ([[good, PDF], [png(blank(300, 200)), 'image/png'], [tiff([blank(300, 200)], 200, 'fax'), 'image/tiff']] as [Uint8Array, FileType][])[i % 3]!;
      const file = new Uint8Array(base);
      for (let k = 0; k < 20; k++) file[random.int(20, file.length - 1)] = random.int(0, 255);
      return [file, type];
    });
    for (const [file, type] of files) {
      const result = await readInvoice(file, type, { timeoutMs: 15_000 }).catch((e: unknown) => e);
      if (result instanceof Error) expect(result).toBeInstanceOf(ReadingError);
    }
  });
});

describe('locked files', () => {
  it('asks for a copy without a password', async () => {
    const junk = `<${'a7'.repeat(32)}>`;
    const file = pdf(
      ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>', `<< /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O ${junk} /U ${junk} >>`],
      `/Encrypt 4 0 R /ID [<${'01'.repeat(16)}> <${'01'.repeat(16)}>]`,
    );
    expect(await failure(file, PDF)).toMatchObject({ code: 'locked', message: expect.stringContaining('password') });
  });
});

describe('files that are too much', () => {
  it('thousands of pages', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 3000; i++) doc.addPage([200, 200]);
    expect(await failure(await doc.save(), PDF)).toMatchObject({ code: 'too_many_pages', message: expect.stringContaining('50 pages') });
  });
  it('more pages than the caller allows, also in a TIFF', async () => {
    expect((await failure((await sample('page-totals')).pdf, PDF, { maxPages: 1 })).code).toBe('too_many_pages');
    expect((await failure(tiff([blank(20, 20), blank(20, 20), blank(20, 20)], 200), 'image/tiff', { maxPages: 2 })).code).toBe('too_many_pages');
  });
  it('pictures that would fill the memory', async () => {
    const large = Buffer.from(png(blank(10, 10)));
    large.writeUInt32BE(60_000, 16);
    large.writeUInt32BE(60_000, 20);
    expect((await failure(new Uint8Array(large), 'image/png')).code).toBe('too_large');
    const photo = Buffer.from(jpeg(blank(16, 16)));
    const frame = photo.indexOf(Buffer.from([0xff, 0xc0]));
    photo.writeUInt16BE(65_000, frame + 5);
    photo.writeUInt16BE(65_000, frame + 7);
    expect((await failure(new Uint8Array(photo), 'image/jpeg')).code).toBe('too_large');
  });
  it('a small TIFF that unpacks to far more than its page', async () => {
    const file = Buffer.from(tiff([blank(64, 64)], 200, 'deflate'));
    const bomb = deflateSync(Buffer.alloc(200_000_000));
    const ifd = file.readUInt32LE(4);
    const at = (tag: number) => {
      for (let i = 0; i < file.readUInt16LE(ifd); i++) if (file.readUInt16LE(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12 + 8;
      throw new Error('no tag');
    };
    file.writeUInt32LE(file.length, at(273));
    file.writeUInt32LE(bomb.length, at(279));
    expect((await failure(new Uint8Array(Buffer.concat([file, bomb])), 'image/tiff')).code).toBe('damaged');
  });
  it('a page that never finishes', async () => {
    // Forms that draw each other ten times over, twelve levels deep.
    const deep = Array.from({ length: 12 }, (_, i) => stream(Buffer.from('/F Do '.repeat(10)), `/Type /XObject /Subtype /Form /BBox [0 0 9 9] /Resources << /XObject << /F ${Math.min(i + 6, 16)} 0 R >> >>`));
    const file = pdf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /XObject << /F 5 0 R >> >> >>', stream(Buffer.from('/F Do')), ...deep, stream(Buffer.from('0 0 5 5 re f'), '/Type /XObject /Subtype /Form /BBox [0 0 9 9]')]);
    const start = performance.now();
    const error = await failure(file, PDF, { timeoutMs: 2000 });
    expect(error.code).toBe('timeout');
    expect(performance.now() - start).toBeLessThan(6000);
  });
  it('a picture that takes longer than allowed, and the thread of the recognizer ends with it', async () => {
    const error = await failure(png({ width: 1700, height: 2200, data: new Uint8Array(1700 * 2200).map((_, i) => ((i * 2654435761) >>> 24) & 255) }), 'image/png', { timeoutMs: 1200 });
    expect(error.code).toBe('timeout');
    // The recognizer has a thread of its own inside the other one. If it went on, it would use the processor.
    const before = process.cpuUsage();
    await new Promise((resolve) => setTimeout(resolve, 400));
    const used = process.cpuUsage(before);
    expect((used.user + used.system) / 1000).toBeLessThan(200);
    expect(threads.length).toBeGreaterThan(0);
  });
});

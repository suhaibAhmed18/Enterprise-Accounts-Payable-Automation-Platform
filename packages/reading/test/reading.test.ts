import { PDFDocument, StandardFonts, TextRenderingMode, setTextRenderingMode } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { readInvoice, type Reading } from '@apex/reading';
import { jpeg, picturePdf, png, scan } from '../accuracy/kit/scan.js';
import { tiff } from '../accuracy/kit/tiff-writer.js';
import type { Truth } from '../accuracy/kit/invoice.js';
import type { FieldName } from '../src/types.js';
import { PDF, sample, valuesOf } from './helpers.js';

const MAIN: FieldName[] = ['number', 'date', 'total'];
const wanted = (truth: Truth) => Object.fromEntries(MAIN.map((name) => [name, truth.fields[name]]));

describe('a PDF with text', () => {
  let reading: Reading;
  let truth: Truth;
  let bytes: Uint8Array;
  let size: number;
  beforeAll(async () => {
    const made = await sample('wire-and-remit', 5);
    ({ truth } = made);
    bytes = made.pdf;
    size = bytes.length;
    reading = await readInvoice(bytes, PDF, { ourNames: truth.ourNames });
  });

  it('gives every field the page prints', () => {
    expect(reading.engine).toBe('text');
    expect(reading.pages).toBe(1);
    expect(valuesOf(reading, Object.keys(truth.fields) as FieldName[])).toEqual(truth.fields);
    expect(reading.lines).toHaveLength(truth.lines.length);
  });

  it('says where each value stands', () => {
    for (const [name, { value, box }] of Object.entries(reading.fields)) {
      if (name === 'currency') continue;
      expect(box, name).toMatchObject({ page: 1 });
      const inside = reading.words.filter((w) => w.box.x + w.box.w / 2 > box!.x && w.box.x + w.box.w / 2 < box!.x + box!.w && w.box.y + w.box.h / 2 > box!.y && w.box.y + w.box.h / 2 < box!.y + box!.h);
      const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!/date/i.test(name)) expect(plain(inside.map((w) => w.text).join('')), name).toContain(plain(value).replace(/00$/, ''));
      for (const edge of [box!.x, box!.y, box!.x + box!.w, box!.y + box!.h]) expect(edge).toBeGreaterThanOrEqual(0), expect(edge).toBeLessThanOrEqual(1);
    }
  });

  it('leaves the bytes of the caller alone', () => expect(bytes.length).toBe(size));
  it('reads words without a confidence, because nothing was guessed', () => expect(reading.words.every((w) => w.confidence === undefined)).toBe(true));
});

describe('scans', () => {
  it('reads a tilted, grainy JPG and puts the boxes where the page shows them', async () => {
    const { pdf, truth } = await sample('bookkeeping-online', 3);
    const [page] = await scan(pdf, { dpi: 200, tilt: 1.8, noise: 10, blur: 0.5 });
    const reading = await readInvoice(jpeg(page!, 60), 'image/jpeg', { ourNames: truth.ourNames });
    expect(reading.engine).toBe('ocr');
    expect(valuesOf(reading, MAIN)).toEqual(wanted(truth));
    const number = reading.fields.number!.box!;
    // On the straight page it stands at 490 of 612 and 175 of 792 points.
    expect(Math.abs(number.x - 490 / 612)).toBeLessThan(0.02);
    expect(Math.abs(number.y - 167 / 792)).toBeLessThan(0.02);
    expect(reading.words.every((w) => w.confidence! >= 0 && w.confidence! <= 1)).toBe(true);
  });

  it('reads a fax of two pages, one of them upside down', async () => {
    const { pdf, truth } = await sample('page-totals', 2);
    const [first, second] = [(await scan(pdf, { dpi: 200, hard: true }))[0]!, (await scan(pdf, { dpi: 200, hard: true, turned: 180 }))[1]!];
    const reading = await readInvoice(tiff([first, second], 200, 'fax'), 'image/tiff', { ourNames: truth.ourNames });
    expect(reading.pages).toBe(2);
    expect(valuesOf(reading, MAIN)).toEqual(wanted(truth));
    // The total stands low on the second page, so on the turned page it is near the top.
    expect(reading.fields.total!.box!.page).toBe(2);
    expect(reading.fields.total!.box!.x).toBeLessThan(0.3);
  });

  it('reads a page that lies on its side', async () => {
    const { pdf, truth } = await sample('split-tax', 2);
    const [page] = await scan(pdf, { dpi: 150, turned: 270 });
    const reading = await readInvoice(png(page!), 'image/png', { ourNames: truth.ourNames });
    expect(valuesOf(reading, MAIN)).toEqual(wanted(truth));
  });

  it('reads the picture and not the hidden text a scanner put over it', async () => {
    const { pdf, truth } = await sample('card-processor', 4);
    const doc = await PDFDocument.load(await picturePdf(await scan(pdf, { dpi: 200 }), 200, 85));
    const page = doc.getPage(0);
    page.pushOperators(setTextRenderingMode(TextRenderingMode.Invisible));
    page.drawText('Invoice number WRONG-1\nAmount due $1.00\nDate of issue January 1, 2020', { x: 40, y: 700, size: 9, font: await doc.embedFont(StandardFonts.Helvetica) });
    const reading = await readInvoice(await doc.save(), PDF, { ourNames: truth.ourNames });
    expect(reading.engine).toBe('ocr');
    expect(valuesOf(reading, MAIN)).toEqual(wanted(truth));
  });
});

describe('other PDFs', () => {
  it('draws a page with the fonts a product may ship', async () => {
    // A stamp over a picture makes the page go through the recognizer, letters in Helvetica included.
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    page.drawImage(await doc.embedPng(png({ width: 60, height: 80, data: new Uint8Array(4800).fill(255) })), { x: 0, y: 0, width: 612, height: 792 });
    page.drawText('Invoice number 48213', { x: 60, y: 700, size: 14, font: await doc.embedFont(StandardFonts.Helvetica) });
    page.drawText('Total due $1,250.00', { x: 60, y: 660, size: 14, font: await doc.embedFont(StandardFonts.HelveticaBold) });
    const reading = await readInvoice(await doc.save(), PDF);
    expect(reading.engine).toBe('ocr');
    expect(valuesOf(reading, ['number', 'total'])).toEqual({ number: '48213', total: '1250.00' });
  });

  it('reads what was typed into a form', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText('Acme Supply Co.', { x: 40, y: 740, size: 16, font });
    page.drawText('Invoice number', { x: 300, y: 700, size: 10, font });
    page.drawText('Invoice total', { x: 300, y: 300, size: 10, font });
    for (const [name, text, y] of [['number', 'F-20991', 696], ['total', '$1,250.00', 296]] as const) {
      const field = doc.getForm().createTextField(name);
      field.setText(text);
      field.addToPage(page, { x: 400, y, width: 120, height: 14, font });
    }
    const reading = await readInvoice(await doc.save(), PDF);
    expect(valuesOf(reading, ['number', 'total'])).toEqual({ number: 'F-20991', total: '1250.00' });
  });

  it('reads an empty page without an error and says that it found nothing', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const reading = await readInvoice(await doc.save(), PDF);
    expect(reading.fields).toEqual({});
    expect(reading.problems).toEqual(['No text was found in this file.']);
  });

  it('gives the page to people when only one of two can be read', async () => {
    const { pdf, truth } = await sample('split-tax', 6);
    const doc = await PDFDocument.load(pdf);
    doc.addPage([612, 792]);
    const reading = await readInvoice(await doc.save(), PDF, { ourNames: truth.ourNames });
    expect(reading.pages).toBe(2);
    expect(reading.fields.total!.value).toBe(truth.fields.total);
  });
});

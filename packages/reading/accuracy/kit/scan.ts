import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas, ImageData, type Canvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { grayOfCanvas, type Gray } from '../../src/pages/gray.js';
import { Random } from './random.js';

export interface ScanStyle {
  dpi: number;
  /** Degrees clockwise. */
  tilt?: number;
  /** Strength of the grain, in gray levels. */
  noise?: number;
  /** Share of pixels that turned black or white. */
  specks?: number;
  /** Radius in pixels. */
  blur?: number;
  /** From 0 to 100; lower means coarser. */
  jpeg?: number;
  /** Ink and paper as gray levels, for pale copies. */
  ink?: number;
  paper?: number;
  /** Darker toward one side, as from a phone or a book. */
  shade?: number;
  /** Only black and white, as from a fax. */
  hard?: boolean;
  turned?: 0 | 90 | 180 | 270;
}

export function canvasOf({ width, height, data }: Gray): Canvas {
  const canvas = createCanvas(width, height);
  const pixels = new ImageData(width, height);
  const colors = new Uint32Array(pixels.data.buffer);
  for (let i = 0; i < colors.length; i++) colors[i] = 0xff000000 | (data[i]! * 0x010101);
  canvas.getContext('2d').putImageData(pixels, 0, 0);
  return canvas;
}

const fonts = `${join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts')}/`.replaceAll('\\', '/');

/** Prints each page and scans it again, badly if asked to. Drawn apart from the reader, with the usual typefaces. */
export async function scan(pdf: Uint8Array, style: ScanStyle, seed = 1): Promise<Gray[]> {
  const loading = getDocument({ data: pdf.slice(), verbosity: 0, standardFontDataUrl: fonts });
  const file = await loading.promise;
  const random = new Random(seed * 7919);
  const pages: Gray[] = [];
  for (let n = 1; n <= file.numPages; n++) {
    const page = await file.getPage(n);
    const viewport = page.getViewport({ scale: style.dpi / 72 });
    const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
    await page.render({ canvas: canvas as never, viewport }).promise;
    pages.push(copy(grayOfCanvas(canvas), style, random));
  }
  await loading.destroy();
  return pages;
}

function copy(page: Gray, style: ScanStyle, random: Random): Gray {
  const source = canvasOf(page);
  const quarter = style.turned ?? 0;
  const swap = quarter === 90 || quarter === 270;
  const canvas = createCanvas(swap ? page.height : page.width, swap ? page.width : page.height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  if (style.blur) context.filter = `blur(${style.blur}px)`;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(((quarter + (style.tilt ?? 0)) * Math.PI) / 180);
  context.drawImage(source, -page.width / 2, -page.height / 2);

  const pixels = new Uint32Array(context.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
  const data = new Uint8Array(pixels.length);
  const ink = style.ink ?? 0;
  const paper = style.paper ?? 255;
  for (let i = 0; i < data.length; i++) {
    let value = ink + ((pixels[i]! & 255) * (paper - ink)) / 255;
    if (style.shade) value *= 1 - (style.shade * (i % canvas.width)) / canvas.width;
    if (style.noise) value += random.normal() * style.noise;
    if (style.specks && random.next() < style.specks) value = random.chance(0.5) ? 0 : 255;
    if (style.hard) value = value < 140 ? 0 : 255;
    data[i] = Math.max(0, Math.min(255, value));
  }
  return { width: canvas.width, height: canvas.height, data };
}

export const png = (page: Gray) => canvasOf(page).toBuffer('image/png');
export const jpeg = (page: Gray, quality = 75) => canvasOf(page).toBuffer('image/jpeg', quality);

/** A PDF that holds only pictures, as office scanners send it. */
export async function picturePdf(pages: Gray[], dpi: number, quality = 75): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const page of pages) {
    const image = await doc.embedJpg(jpeg(page, quality));
    const size: [number, number] = [(page.width * 72) / dpi, (page.height * 72) / dpi];
    doc.addPage(size).drawImage(image, { x: 0, y: 0, width: size[0], height: size[1] });
  }
  return doc.save();
}

import { type Canvas, createCanvas, ImageData } from '@napi-rs/canvas';
import { ReadingError } from '../errors.js';
import { limits } from '../limits.js';
import type { FileType } from '../types.js';
import type { Gray } from './gray.js';
import { drawPicture } from './picture.js';
import { TiffFile } from './tiff.js';

export interface PageImage {
  width: number;
  height: number;
  jpeg: Uint8Array;
}

/** Each page as a JPG in its own colors. The file itself stays as it came in. */
export async function showPages(file: Uint8Array, type: FileType, maxPages: number = limits.pages): Promise<PageImage[]> {
  if (type === 'application/pdf') throw new ReadingError('unsupported', 'A PDF can be shown as it is.');
  if (type !== 'image/tiff') return [await jpegOf((await drawPicture(file, type, limits.showPixels)).canvas)];
  const tiff = new TiffFile(file, maxPages);
  const pages: PageImage[] = [];
  for (let page = 1; page <= tiff.count; page++) pages.push(await jpegOf(canvasOf(tiff.page(page).picture)));
  return pages;
}

async function jpegOf(canvas: Canvas): Promise<PageImage> {
  return { width: canvas.width, height: canvas.height, jpeg: new Uint8Array(await canvas.encode('jpeg', 88)) };
}

function canvasOf({ width, height, data }: Gray): Canvas {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, k = 0; i < data.length; i++, k += 4) {
    rgba[k] = rgba[k + 1] = rgba[k + 2] = data[i]!;
    rgba[k + 3] = 255;
  }
  const full = createCanvas(width, height);
  full.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
  const scale = Math.sqrt(limits.showPixels / (width * height));
  if (scale >= 1) return full;
  const canvas = createCanvas(Math.round(width * scale), Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(full, 0, 0, canvas.width, canvas.height);
  return canvas;
}

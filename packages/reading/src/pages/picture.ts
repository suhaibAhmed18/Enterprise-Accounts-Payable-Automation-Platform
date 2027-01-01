import { type Canvas, createCanvas, loadImage } from '@napi-rs/canvas';
import { ReadingError } from '../errors.js';
import { limits } from '../limits.js';
import { checkSize, likelyDpi, pictureFacts } from './check.js';
import { grayOfCanvas, type Gray } from './gray.js';

export interface PagePicture {
  picture: Gray;
  dpi: number;
}

/** Opens a PNG or JPG. Photos come out the way a browser shows them, turned as their EXIF data says. */
export async function openPicture(file: Uint8Array, type: 'image/png' | 'image/jpeg'): Promise<PagePicture> {
  const { canvas, dpi } = await drawPicture(file, type, limits.workPixels * 1.5);
  return { picture: grayOfCanvas(canvas), dpi };
}

/** The picture in its own colors, and never with more pixels than `most`. */
export async function drawPicture(file: Uint8Array, type: 'image/png' | 'image/jpeg', most: number): Promise<{ canvas: Canvas; dpi: number }> {
  const facts = pictureFacts(file, type);
  checkSize(facts.width, facts.height);
  const image = await loadImage(Buffer.from(file.buffer, file.byteOffset, file.byteLength)).catch(() => {
    throw new ReadingError('damaged', 'This picture is damaged and cannot be opened. Ask the sender for a new copy.');
  });
  const scale = Math.min(1, Math.sqrt(most / (image.width * image.height)));
  const canvas = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  // See-through parts lie on white paper.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, dpi: likelyDpi(facts.width, facts.height, facts.dpi) * scale };
}

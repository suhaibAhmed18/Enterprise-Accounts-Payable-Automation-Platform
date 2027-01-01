import { createCanvas, loadImage } from '@napi-rs/canvas';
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
  const facts = pictureFacts(file, type);
  checkSize(facts.width, facts.height);
  const image = await loadImage(Buffer.from(file.buffer, file.byteOffset, file.byteLength)).catch(() => {
    throw new ReadingError('damaged', 'This picture is damaged and cannot be opened. Ask the sender for a new copy.');
  });
  const scale = Math.min(1, Math.sqrt((limits.workPixels * 1.5) / (image.width * image.height)));
  const canvas = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { picture: grayOfCanvas(canvas), dpi: likelyDpi(facts.width, facts.height, facts.dpi) * scale };
}

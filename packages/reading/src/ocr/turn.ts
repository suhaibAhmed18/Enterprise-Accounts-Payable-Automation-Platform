import { createCanvas, ImageData } from '@napi-rs/canvas';
import { grayOfCanvas, type Gray } from '../pages/gray.js';
import { shrink } from './clean.js';

export type Quarter = 0 | 90 | 180 | 270;

/** Turns clockwise without losing a pixel. */
export function turn({ width, height, data }: Gray, quarter: Quarter): Gray {
  if (quarter === 0) return { width, height, data };
  const swap = quarter !== 180;
  const w = swap ? height : width;
  const h = swap ? width : height;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = quarter === 90 ? x * w + (w - 1 - y) : quarter === 180 ? (h - 1 - y) * w + (w - 1 - x) : (h - 1 - x) * w + y;
      out[at] = data[y * width + x]!;
    }
  }
  return { width: w, height: h, data: out };
}

/** Sizes and rotates around the middle, clockwise in degrees. `paper` fills the corners. */
export function adjust(page: Gray, scale: number, degrees: number, paper = 255): Gray {
  if (scale === 1 && degrees === 0) return page;
  const source = createCanvas(page.width, page.height);
  const band = 256;
  for (let y = 0; y < page.height; y += band) {
    const rows = Math.min(band, page.height - y);
    const pixels = new ImageData(page.width, rows);
    const colors = new Uint32Array(pixels.data.buffer);
    for (let i = 0; i < colors.length; i++) colors[i] = 0xff000000 | (page.data[y * page.width + i]! * 0x010101);
    source.getContext('2d').putImageData(pixels, 0, y);
  }
  const canvas = createCanvas(Math.round(page.width * scale), Math.round(page.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = `rgb(${paper} ${paper} ${paper})`;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.scale(scale, scale);
  context.drawImage(source, -page.width / 2, -page.height / 2);
  return grayOfCanvas(canvas);
}

interface Dots {
  width: number;
  height: number;
  x: Int32Array;
  y: Int32Array;
}

/** Ink of a cleaned page at about 75 dpi, as a list of points. */
function dots(page: Gray, dpi: number): Dots {
  const small = shrink(page, Math.max(1, Math.round(dpi / 75)));
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < small.data.length; i++) {
    if (small.data[i]! < 170) {
      x.push(i % small.width);
      y.push(Math.floor(i / small.width));
    }
  }
  return { width: small.width, height: small.height, x: Int32Array.from(x), y: Int32Array.from(y) };
}

/** Large when the ink falls into clear rows at this slant, as straight lines of text do. */
function sharpness({ width, height, x, y }: Dots, degrees: number, sideways: boolean): number {
  const slant = Math.tan((degrees * Math.PI) / 180);
  const along = sideways ? y : x;
  const across = sideways ? x : y;
  const size = (sideways ? width : height) + 2 * Math.ceil(Math.abs(slant) * (sideways ? height : width)) + 2;
  const offset = Math.ceil(Math.abs(slant) * (sideways ? height : width));
  const rows = new Float64Array(size);
  for (let i = 0; i < x.length; i++) rows[Math.round(across[i]! - slant * along[i]!) + offset]!++;
  let sum = 0;
  for (let i = 1; i < size; i++) sum += (rows[i]! - rows[i - 1]!) ** 2;
  return sum / Math.max(1, x.length);
}

export interface Slant {
  /** The lines of text run up and down the page. */
  sideways: boolean;
  /** How far the lines drop to the right, in degrees. */
  degrees: number;
}

/** Finds the direction of the text from a cleaned page without ruled lines. */
export function slantOf(page: Gray, dpi: number): Slant {
  const points = dots(page, dpi);
  if (points.x.length < 50) return { sideways: false, degrees: 0 };
  const best = (sideways: boolean) => {
    let found = { degrees: 0, value: sharpness(points, 0, sideways) };
    const search = (from: number, to: number, step: number) => {
      for (let degrees = from; degrees <= to + 1e-9; degrees += step) {
        const value = sharpness(points, degrees, sideways);
        if (value > found.value) found = { degrees, value };
      }
    };
    search(-10, 10, 0.5);
    search(found.degrees - 0.5, found.degrees + 0.5, 0.1);
    return found;
  };
  const upright = best(false);
  const side = best(true);
  const sideways = side.value > upright.value * 1.15;
  const { degrees } = sideways ? side : upright;
  return { sideways, degrees: Math.abs(degrees) < 0.15 ? 0 : degrees };
}

import type { Canvas } from '@napi-rs/canvas';

/** A page as shades of gray: 0 is black, 255 is white. */
export interface Gray {
  width: number;
  height: number;
  data: Uint8Array;
}

/** See-through parts count as white paper. */
export function grayOfRgba(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    const light = (rgba[p]! * 77 + rgba[p + 1]! * 151 + rgba[p + 2]! * 28) >> 8;
    const alpha = rgba[p + 3]!;
    data[i] = alpha === 255 ? light : 255 - (((255 - light) * alpha) / 255);
  }
  return { width, height, data };
}

/** Reads the canvas in bands, so a large page never exists twice in full color. */
export function grayOfCanvas(canvas: Canvas): Gray {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const data = new Uint8Array(width * height);
  const band = 256;
  for (let y = 0; y < height; y += band) {
    const rows = Math.min(band, height - y);
    data.set(grayOfRgba(context.getImageData(0, y, width, rows).data, width, rows).data, y * width);
  }
  return { width, height, data };
}

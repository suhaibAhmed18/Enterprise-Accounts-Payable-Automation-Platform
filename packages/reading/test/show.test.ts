import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { tiff } from '../accuracy/kit/tiff-writer.js';
import { pagesOf } from '@apex/reading';
import type { Gray } from '../src/pages/gray.js';

const SHOWN = 6_000_000;
const sheet = (width: number, height: number, ink = 0): Gray => {
  const data = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < height / 2; y++) data.fill(ink, y * width, y * width + Math.floor(width / 2));
  return { width, height, data };
};
/** The colors of a few points, given as shares of the page. */
async function colorsAt(jpeg: Uint8Array, points: [number, number][]): Promise<number[][]> {
  const image = await loadImage(Buffer.from(jpeg));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return points.map(([x, y]) => [...context.getImageData(Math.floor(x * image.width), Math.floor(y * image.height), 1, 1).data].slice(0, 3));
}
const near = (color: number[], wanted: number[]) => color.forEach((c, i) => expect(Math.abs(c - wanted[i]!)).toBeLessThan(12));

describe('pages to look at', () => {
  it.each(['none', 'deflate', 'fax'] as const)('shows every page of a TIFF packed with %s', async (packing) => {
    const pages = await pagesOf(tiff([sheet(600, 800), sheet(800, 600)], 200, packing), 'image/tiff');
    expect(pages.map((p) => [p.width, p.height])).toEqual([[600, 800], [800, 600]]);
    const [dark, light] = await colorsAt(pages[1]!.jpeg, [[0.2, 0.2], [0.8, 0.8]]);
    near(dark!, [0, 0, 0]);
    near(light!, [255, 255, 255]);
  });

  it('keeps the colors of a picture, and lays see-through parts on white paper', async () => {
    const canvas = createCanvas(400, 500);
    const context = canvas.getContext('2d');
    context.fillStyle = '#1c36c9';
    context.fillRect(0, 0, 200, 500);
    const [page] = await pagesOf(new Uint8Array(await canvas.encode('png')), 'image/png');
    const [blue, paper] = await colorsAt(page!.jpeg, [[0.25, 0.5], [0.75, 0.5]]);
    near(blue!, [28, 54, 201]);
    near(paper!, [255, 255, 255]);
  });

  it('makes a very large scan smaller and keeps its shape', async () => {
    const [page] = await pagesOf(tiff([sheet(5100, 6600)], 600, 'fax'), 'image/tiff');
    expect(page!.width * page!.height).toBeLessThanOrEqual(SHOWN * 1.01);
    expect(page!.height / page!.width).toBeCloseTo(6600 / 5100, 2);
  });

  it('has the same limits as reading', async () => {
    await expect(pagesOf(tiff([sheet(20, 20), sheet(20, 20)], 200), 'image/tiff', { maxPages: 1 })).rejects.toMatchObject({ code: 'too_many_pages' });
    await expect(pagesOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), 'image/png')).rejects.toMatchObject({ code: 'damaged' });
    await expect(pagesOf(tiff([sheet(3000, 3000)], 300, 'fax'), 'image/tiff', { timeoutMs: 1 })).rejects.toMatchObject({ code: 'timeout' });
  });
});

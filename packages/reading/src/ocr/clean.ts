import type { Gray } from '../pages/gray.js';

/** Averages square blocks of pixels. */
export function shrink({ width, height, data }: Gray, factor: number): Gray {
  const w = Math.max(1, Math.floor(width / factor));
  const h = Math.max(1, Math.floor(height / factor));
  const out = new Uint8Array(w * h);
  const area = factor * factor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        const row = (y * factor + dy) * width + x * factor;
        for (let dx = 0; dx < factor; dx++) sum += data[Math.min(row + dx, data.length - 1)]!;
      }
      out[y * w + x] = sum / area;
    }
  }
  return { width: w, height: h, data: out };
}

/** The middle value of each square block: the paper, unless more than half of the block is ink. */
function middles({ width, height, data }: Gray, factor: number): Gray {
  const w = Math.max(1, Math.floor(width / factor));
  const h = Math.max(1, Math.floor(height / factor));
  const out = new Uint8Array(w * h);
  const block = new Uint8Array(factor * factor);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let dy = 0; dy < factor; dy++) {
        const from = (y * factor + dy) * width + x * factor;
        block.set(data.subarray(from, from + factor), dy * factor);
      }
      out[y * w + x] = block.sort()[block.length >> 1]!;
    }
  }
  return { width: w, height: h, data: out };
}

/** The middle value around each pixel, over a window of (2rx+1) by (2ry+1). */
function median({ width, height, data }: Gray, rx: number, ry: number): Gray {
  const out = new Uint8Array(width * height);
  const counts = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - ry);
    const bottom = Math.min(height - 1, y + ry);
    counts.fill(0);
    let total = 0;
    const column = (x: number, step: 1 | -1) => {
      for (let j = top; j <= bottom; j++) counts[data[j * width + x]!]! += step;
      total += step * (bottom - top + 1);
    };
    for (let x = 0; x < Math.min(rx, width); x++) column(x, 1);
    for (let x = 0; x < width; x++) {
      if (x + rx < width) column(x + rx, 1);
      if (x - rx - 1 >= 0) column(x - rx - 1, -1);
      let seen = 0;
      let value = 0;
      while ((seen += counts[value]!) * 2 < total) value++;
      out[y * width + x] = value;
    }
  }
  return { width, height, data: out };
}

/**
 * Black text on even white paper, whatever the scan looked like. Each pixel is compared with the paper
 * around it, so shadows, gray paper and pale print go away, and white text on a dark band turns black.
 */
export function evenOut(page: Gray, dpi: number): Gray {
  const factor = Math.max(2, Math.round(dpi / 37));
  const paper = median(middles(page, factor), 8, 2);
  const { width, height, data } = page;
  const apart = new Uint8Array(width * height);
  const counts = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, Math.min(paper.height - 1, Math.round(y / factor - 0.5)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, Math.min(paper.width - 1, Math.round(x / factor - 0.5)));
      const difference = Math.abs(data[y * width + x]! - paper.data[y0 * paper.width + x0]!);
      apart[y * width + x] = difference;
      counts[difference]!++;
    }
  }
  // Ink is the darkest few pixels; a pale page is stretched until its ink is black.
  const inked = (width * height) * 0.008;
  let ink = 255;
  for (let seen = 0; ink > 40 && (seen += counts[ink]!) < inked; ink--);
  // Most of the page is paper, so the middle difference measures its grain.
  let grain = 0;
  for (let seen = 0; (seen += counts[grain]!) < (width * height) / 2; grain++);
  const floor = Math.min(ink * 0.4, Math.max(ink * 0.1, grain * 3.5));
  const gain = 255 / (ink * 0.95 - floor);
  for (let i = 0; i < apart.length; i++) apart[i] = 255 - Math.max(0, Math.min(255, (apart[i]! - floor) * gain));
  return { width, height, data: apart };
}

/** Takes out ruled lines and boxes, which otherwise hide or split the text beside them. */
export function withoutRules(page: Gray, dpi: number): Gray {
  const { width, height } = page;
  const data = page.data.slice();
  const long = Math.round(dpi * 0.45);
  const thick = Math.max(3, Math.round(dpi * 0.022));
  const dark = (x: number, y: number) => page.data[y * width + x]! < 150;

  const erase = (along: number, across: number, at: (a: number, b: number) => number, isDark: (a: number, b: number) => boolean) => {
    // For each pixel, how long the dark run through it is; short runs are letters.
    for (let b = 0; b < across; b++) {
      let start = -1;
      let gap = 0;
      for (let a = 0; a <= along; a++) {
        if (a < along && isDark(a, b)) {
          if (start < 0) start = a;
          gap = 0;
        } else if (start >= 0 && (a >= along || ++gap > 2)) {
          const end = a - gap;
          if (end - start >= long) {
            for (let i = start; i <= Math.min(end, along - 1); i++) {
              let up = 0;
              let down = 0;
              while (up <= thick && b - up - 1 >= 0 && isDark(i, b - up - 1)) up++;
              while (down <= thick && b + down + 1 < across && isDark(i, b + down + 1)) down++;
              if (up + down + 1 <= thick) for (let j = b - up - 1; j <= b + down + 1; j++) if (j >= 0 && j < across) data[at(i, j)] = 255;
            }
          }
          start = -1;
          gap = 0;
        }
      }
    }
  };
  erase(width, height, (a, b) => b * width + a, (a, b) => dark(a, b));
  erase(height, width, (a, b) => a * width + b, (a, b) => dark(b, a));
  return { width, height, data };
}

/** How rough the page is: the share of ink pixels standing alone. */
export function speckle({ width, height, data }: Gray): number {
  let ink = 0;
  let alone = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (data[i]! >= 128) continue;
      ink++;
      let near = 0;
      for (const j of [i - 1, i + 1, i - width, i + width]) if (data[j]! < 128) near++;
      if (near <= 1) alone++;
    }
  }
  return ink ? alone / ink : 0;
}

/** Removes salt and pepper noise and keeps the edges of letters. */
export function despeckle(page: Gray): Gray {
  const { width, height, data } = page;
  const out = data.slice();
  const near = new Uint8Array(9);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      for (let k = 0, dy = -width; dy <= width; dy += width) for (let dx = -1; dx <= 1; dx++) near[k++] = data[i + dy + dx]!;
      // Partial sort up to the middle is enough for the median of nine.
      for (let a = 0; a <= 4; a++) for (let b = a + 1; b < 9; b++) if (near[b]! < near[a]!) [near[a], near[b]] = [near[b]!, near[a]!];
      out[i] = near[4]!;
    }
  }
  return { width, height, data: out };
}

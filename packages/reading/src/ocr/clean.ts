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

/**
 * The usual value around each block, over a window of (2rx+1) by (2ry+1). Light wins a close call,
 * so the heavy letters of a heading are ink and not paper.
 */
function around({ width, height, data }: Gray, rx: number, ry: number): Gray {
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
      let seen = counts[0]!;
      let value = 0;
      while (seen < total * 0.62 && value < 255) seen += counts[++value]!;
      out[y * width + x] = value;
    }
  }
  return { width, height, data: out };
}

interface Band {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Its darkness at each column, because a shadow can fall over it. */
  shades: Uint8Array;
}

/** The value in the middle when all pixels are sorted. */
export function middleOf(data: Uint8Array): number {
  const counts = new Uint32Array(256);
  for (const value of data) counts[value]!++;
  let value = 0;
  for (let seen = counts[0]!; seen < data.length / 2; ) seen += counts[++value]!;
  return value;
}

/** Dark boxes, such as the head of a table with white letters, with their exact edges. */
function darkBands(page: Gray, blocks: Gray, factor: number, paper: number): Band[] {
  const { width, height } = blocks;
  const seen = new Uint8Array(width * height);
  const dark = (i: number) => blocks.data[i]! < paper - 65;
  const bands: Band[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !dark(start)) continue;
    const box = { x0: width, y0: height, x1: 0, y1: 0 };
    const stack = [start];
    let size = 0;
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      size++;
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const j = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[j] || !dark(j)) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    const [w, h] = [box.x1 - box.x0 + 1, box.y1 - box.y0 + 1];
    if (w < 8 || h < 4 || size < w * h * 0.62) continue;
    const band = exact(page, { x0: box.x0 * factor, y0: box.y0 * factor, x1: Math.min(page.width, (box.x1 + 1) * factor), y1: Math.min(page.height, (box.y1 + 1) * factor) }, factor);
    if (band) bands.push(band);
  }
  return bands;
}

/** Moves the edges of a band from whole blocks to the pixel where the dark begins. Null for what has no straight edges, such as large letters. */
function exact(page: Gray, band: Omit<Band, 'shades'>, factor: number): Band | null {
  const shades = new Uint8Array(page.width);
  const reach = factor * 6;
  const counts = new Uint32Array(256);
  for (let x = band.x0; x < band.x1; x += factor) {
    counts.fill(0);
    let total = 0;
    for (let y = band.y0; y < band.y1; y += 2) for (let i = Math.max(band.x0, x - reach); i < Math.min(band.x1, x + reach); i += 3, total++) counts[page.data[y * page.width + i]!]!++;
    let shade = 0;
    for (let seen = counts[0]!; seen < total / 2; ) seen += counts[++shade]!;
    shades.fill(shade, x, x + factor);
  }
  shades.fill(shades[band.x0]!, 0, band.x0);
  shades.fill(shades[band.x1 - 1]!, band.x1);
  const inBand = (x: number, y: number) => x >= 0 && y >= 0 && x < page.width && y < page.height && Math.abs(page.data[y * page.width + x]! - shades[x]!) < 45;
  const row = (y: number) => {
    let hits = 0;
    let all = 0;
    for (let x = band.x0 + factor; x < band.x1 - factor; x += 3, all++) if (inBand(x, y)) hits++;
    return hits / Math.max(1, all);
  };
  const column = (x: number) => {
    let hits = 0;
    let all = 0;
    for (let y = band.y0 + factor; y < band.y1 - factor; y += 2, all++) if (inBand(x, y)) hits++;
    return hits / Math.max(1, all);
  };
  const edge = (from: number, step: 1 | -1, share: (at: number) => number) => {
    let at = from - step * 2 * factor;
    for (let i = 0; i < 4 * factor && share(at) < 0.5; i++) at += step;
    return at;
  };
  const found = { x0: edge(band.x0, 1, column), y0: edge(band.y0, 1, row), x1: edge(band.x1, -1, column) + 1, y1: edge(band.y1, -1, row) + 1, shades };
  // Right inside its edges a band is evenly dark; letters are not.
  const sides = [row(found.y0 + 3), row(found.y1 - 4), column(found.x0 + 3), column(found.x1 - 4)];
  return Math.min(...sides) > 0.8 ? found : null;
}

/**
 * Black text on even white paper, whatever the scan looked like. Each pixel is compared with the paper
 * around it, so shadows, gray paper and pale print go away, and white text on a dark band turns black.
 */
export function evenOut(page: Gray, dpi: number): Gray {
  const factor = Math.max(2, Math.round(dpi / 37));
  const blocks = middles(page, factor);
  const usual = middleOf(blocks.data);
  const bands = darkBands(page, blocks, factor, usual);
  for (const band of bands) {
    // Blocks of a band say nothing about the paper beside it.
    const top = Math.max(0, Math.floor(band.y0 / factor));
    const bottom = Math.min(blocks.height - 1, Math.floor(band.y1 / factor));
    for (let x = Math.max(0, Math.floor(band.x0 / factor)); x <= Math.min(blocks.width - 1, Math.floor(band.x1 / factor)); x++) {
      const above = top > 2 ? blocks.data[(top - 2) * blocks.width + x]! : usual;
      const paper = Math.abs(above - usual) < 50 ? above : usual;
      for (let y = top; y <= bottom; y++) blocks.data[y * blocks.width + x] = paper;
    }
  }
  const paper = around(blocks, 11, 2);
  const { width, height, data } = page;
  const apart = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, Math.min(paper.height - 1, Math.round(y / factor - 0.5)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, Math.min(paper.width - 1, Math.round(x / factor - 0.5)));
      apart[y * width + x] = Math.abs(data[y * width + x]! - paper.data[y0 * paper.width + x0]!);
    }
  }
  for (const band of bands) {
    const edge = Math.max(1, Math.round(dpi / 200));
    for (let y = Math.max(0, band.y0 - edge); y < Math.min(height, band.y1 + edge); y++) {
      for (let x = Math.max(0, band.x0 - edge); x < Math.min(width, band.x1 + edge); x++) {
        const inside = y >= band.y0 + edge && y < band.y1 - edge && x >= band.x0 + edge && x < band.x1 - edge;
        apart[y * width + x] = inside ? Math.abs(data[y * width + x]! - band.shades[x]!) : 0;
      }
    }
  }
  const counts = new Uint32Array(256);
  for (const value of apart) counts[value]!++;
  // Ink is the darkest few pixels; a pale page is stretched until its ink is black.
  const inked = width * height * 0.008;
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

/** Wipes single pixels that stand out from all around them, as on faxes. Dots and letters are larger than that. */
export function withoutSpecks({ width, height, data }: Gray): Gray {
  const out = data.slice();
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const value = data[i]!;
      const [left, right, up, down] = [data[i - 1]!, data[i + 1]!, data[i - width]!, data[i + width]!];
      const far = value < left ? left - value > 60 && right - value > 60 && up - value > 60 && down - value > 60 : value - left > 60 && value - right > 60 && value - up > 60 && value - down > 60;
      if (!far) continue;
      let alike = 0;
      for (const j of [i - width - 1, i - width + 1, i + width - 1, i + width + 1]) if (Math.abs(data[j]! - value) < 60) alike++;
      if (alike < 2) out[i] = (left + right + up + down) / 4;
    }
  }
  return { width, height, data: out };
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

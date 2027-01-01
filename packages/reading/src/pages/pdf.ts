import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/types/src/display/api.js';
import type { PageViewport } from 'pdfjs-dist/types/src/display/page_viewport.js';
import { ReadingError } from '../errors.js';
import { limits } from '../limits.js';
import { grayOfCanvas } from './gray.js';
import type { PagePicture } from './picture.js';

const assets = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const folder = (name: string) => `${join(assets, name)}/`.replaceAll('\\', '/');

/** A piece of text as the PDF placed it, in points on the page as displayed. */
export interface Piece {
  text: string;
  /** Start of the baseline. */
  x: number;
  y: number;
  /** Length along the baseline. */
  length: number;
  size: number;
  /** Direction of the text in degrees, clockwise; 0 is upright. */
  angle: number;
}

export interface TextPage {
  width: number;
  height: number;
  pieces: Piece[];
  layers: Layers;
}

export class PdfFile {
  private constructor(private readonly doc: PDFDocumentProxy) {}

  static async open(bytes: Uint8Array): Promise<PdfFile> {
    try {
      const doc = await pdfjs.getDocument({
        data: bytes,
        verbosity: 0,
        standardFontDataUrl: folder('standard_fonts'),
        cMapUrl: folder('cmaps'),
        wasmUrl: folder('wasm'),
        iccUrl: folder('iccs'),
        useWorkerFetch: false,
        enableXfa: false,
        maxImageSize: limits.imagePixels,
      }).promise;
      return new PdfFile(doc);
    } catch (error) {
      if (error instanceof Error && error.name === 'PasswordException') {
        throw new ReadingError('locked', 'This PDF is protected with a password. Ask the sender for a copy without one.');
      }
      throw new ReadingError('damaged', 'This PDF is damaged and cannot be opened. Ask the sender for a new copy.');
    }
  }

  get count(): number {
    return this.doc.numPages;
  }

  async text(number: number): Promise<TextPage> {
    const page = await this.doc.getPage(number);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const pieces: Piece[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [a, b, c, d, e, f] = pdfjs.Util.transform(view.transform, item.transform) as [number, number, number, number, number, number];
      const size = Math.hypot(c, d);
      if (!(size > 0) || !Number.isFinite(item.width)) continue;
      pieces.push({ text: item.str, x: e, y: f, length: item.width * view.scale, size, angle: (Math.atan2(b, a) * 180) / Math.PI });
    }
    pieces.push(...(await filledIn(page, view)));
    const layers = pieces.length ? await layersOf(page, view.width, view.height) : { hidden: false, picture: 1 };
    return { width: view.width, height: view.height, pieces, layers };
  }

  /** The page as a picture, at the wanted resolution or as near to it as the size of the page allows. */
  async image(number: number, dpi: number): Promise<PagePicture> {
    const page = await this.doc.getPage(number);
    const size = page.getViewport({ scale: 1 });
    const largest = Math.sqrt(limits.workPixels / (size.width * size.height));
    const scale = Math.min(dpi / 72, largest);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
    await page.render({ canvas: canvas as never, viewport, intent: 'print' }).promise;
    page.cleanup();
    return { picture: grayOfCanvas(canvas), dpi: scale * 72 };
  }

  async close(): Promise<void> {
    await this.doc.loadingTask.destroy();
  }
}

/** What was typed into the fields of a PDF form, which is not part of the page's own text. */
async function filledIn(page: PDFPageProxy, view: PageViewport): Promise<Piece[]> {
  const pieces: Piece[] = [];
  for (const field of (await page.getAnnotations()) as { subtype?: string; fieldValue?: unknown; rect?: number[]; hidden?: boolean; defaultAppearanceData?: { fontSize?: number } }[]) {
    if (field.subtype !== 'Widget' || field.hidden || typeof field.fieldValue !== 'string' || !field.rect) continue;
    const [a, b, c, d, e, f] = view.transform as [number, number, number, number, number, number];
    const [left = 0, low = 0, right = 0, high = 0] = field.rect;
    const [x0, y0, x1, y1] = [a * left + c * low + e, b * left + d * low + f, a * right + c * high + e, b * right + d * high + f];
    const lines = field.fieldValue.split(/[\r\n]+/).filter((line) => line.trim());
    const height = Math.abs(y1 - y0) / Math.max(1, lines.length);
    const size = Math.min(field.defaultAppearanceData?.fontSize || 10, height * 0.9);
    lines.forEach((text, i) => pieces.push({ text, x: Math.min(x0, x1) + 2, y: Math.min(y0, y1) + height * (i + 0.5) + size * 0.35, length: Math.min(Math.abs(x1 - x0), text.length * size * 0.5), size, angle: 0 }));
  }
  return pieces;
}

interface Layers {
  /** Text in render mode 3, which draws nothing. Scanners use it for their own recognized text. */
  hidden: boolean;
  /** Share of the page under its largest picture. */
  picture: number;
}

/** Goes through the drawing commands of a page to see whether it is a scan in disguise. */
async function layersOf(page: PDFPageProxy, width: number, height: number): Promise<Layers> {
  const { OPS, Util } = pdfjs;
  const { fnArray, argsArray } = await page.getOperatorList();
  let state = { invisible: false, matrix: [1, 0, 0, 1, 0, 0] };
  const before: (typeof state)[] = [];
  const layers: Layers = { hidden: false, picture: 0 };
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    const args = argsArray[i] as unknown[] | null;
    if (op === OPS.save) before.push({ ...state });
    else if (op === OPS.restore) state = before.pop() ?? state;
    else if (op === OPS.transform && args) state.matrix = Util.transform(state.matrix, args as number[]) as number[];
    else if (op === OPS.setTextRenderingMode) state.invisible = args?.[0] === 3;
    else if (op === OPS.showText && state.invisible) layers.hidden = true;
    else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject || op === OPS.paintImageMaskXObject) {
      const [a = 0, b = 0, c = 0, d = 0] = state.matrix;
      layers.picture = Math.max(layers.picture, Math.abs(a * d - b * c) / (width * height));
    }
  }
  return layers;
}

/** Words that stand on almost any page in English, to notice text whose letters come out scrambled. */
const COMMON = /\b(?:the|and|of|to|for|in|on|is|date|total|invoice|number|amount|page|tax|phone|description|quantity|price|bill|ship|no|inc|llc|street|ave|road|due|terms|order|item)\b/gi;

/** Whether the text of a page can be used as it is, or the page has to be read from its picture. */
export function isUsable({ pieces, layers }: TextPage): boolean {
  const text = pieces.map((p) => p.text).join(' ');
  const letters = text.replace(/[^a-z0-9]/gi, '').length;
  if (letters < 12 || layers.hidden) return false;
  // A stamp or a page number on top of a scan.
  if (layers.picture > 0.5 && letters < 200) return false;
  // Private and missing characters: the font does not say what its letters are.
  const odd = text.replace(/[\s\x20-\x7e\u00a0-\u00ff\u2010-\u2026\u20ac\u2122\u2022]/g, '').length;
  if (odd > text.length * 0.12) return false;
  return letters < 120 || (text.match(COMMON)?.length ?? 0) >= 2;
}

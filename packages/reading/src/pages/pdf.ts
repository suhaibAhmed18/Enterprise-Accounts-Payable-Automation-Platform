import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/types/src/display/api.js';
import { ReadingError } from '../errors.js';
import { limits } from '../limits.js';
import { grayOfCanvas, type Gray } from './gray.js';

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
  /** Text that is in the file but not visible, such as the search layer of a scanner. */
  hidden: boolean;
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
    const hidden = pieces.length > 0 && (await hasHiddenText(page));
    return { width: view.width, height: view.height, pieces, hidden };
  }

  async image(number: number, dpi: number): Promise<Gray> {
    const page = await this.doc.getPage(number);
    const size = page.getViewport({ scale: 1 });
    const largest = Math.sqrt(limits.workPixels / (size.width * size.height));
    const viewport = page.getViewport({ scale: Math.min(dpi / 72, largest) });
    const canvas = createCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
    await page.render({ canvas: canvas as never, viewport, intent: 'print' }).promise;
    page.cleanup();
    return grayOfCanvas(canvas);
  }

  async close(): Promise<void> {
    await this.doc.loadingTask.destroy();
  }
}

/** Render mode 3 draws nothing. Scanners use it for their own recognized text, which carries no confidence. */
async function hasHiddenText(page: PDFPageProxy): Promise<boolean> {
  const { fnArray, argsArray } = await page.getOperatorList();
  let invisible = false;
  const before: boolean[] = [];
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    if (op === pdfjs.OPS.setTextRenderingMode) invisible = argsArray[i]?.[0] === 3;
    else if (op === pdfjs.OPS.save) before.push(invisible);
    else if (op === pdfjs.OPS.restore) invisible = before.pop() ?? false;
    else if (invisible && op === pdfjs.OPS.showText) return true;
  }
  return false;
}

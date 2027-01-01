import { ReadingError } from './errors.js';
import { findFields, type Findings, type FindOptions } from './fields/find.js';
import { tokensOfText, wordOf, type PageTokens } from './layout/tokens.js';
import { limits } from './limits.js';
import { confirm, lookAtDoubts } from './ocr/confirm.js';
import { Engine } from './ocr/engine.js';
import { readPicture, type Picture } from './ocr/read.js';
import { isUsable, PdfFile } from './pages/pdf.js';
import { openPicture, type PagePicture } from './pages/picture.js';
import { TiffFile } from './pages/tiff.js';
import type { FileType, Found, ReadOptions, Reading } from './types.js';

/** A file as a row of pages that have text, a picture, or both. */
interface Source {
  count: number;
  text(page: number): Promise<PageTokens | null>;
  picture(page: number): Promise<PagePicture>;
  close(): Promise<void>;
}

const tooMany = (most: number) => new ReadingError('too_many_pages', `This file has more than ${most} pages. Send only the pages of the invoice.`);

async function open(file: Uint8Array, type: FileType, maxPages: number): Promise<Source> {
  if (type === 'application/pdf') {
    const pdf = await PdfFile.open(file);
    if (pdf.count > maxPages) throw tooMany(maxPages);
    return {
      count: pdf.count,
      async text(page) {
        const found = await pdf.text(page);
        return isUsable(found) ? tokensOfText(page, found) : null;
      },
      picture: (page) => pdf.image(page, 300),
      close: () => pdf.close(),
    };
  }
  const closed = async () => undefined;
  if (type === 'image/tiff') {
    const tiff = new TiffFile(file, maxPages);
    return { count: tiff.count, text: async () => null, picture: async (page) => tiff.page(page), close: closed };
  }
  const picture = await openPicture(file, type);
  return { count: 1, text: async () => null, picture: async () => picture, close: closed };
}

/** Not the fault of the file, so nobody should ask the sender for another one. */
const missing = new ReadingError('unsupported', 'Scans cannot be read on this server, because a part of the product is missing. Ask your administrator to install it again.');

/** The words are worth showing even if something about them makes the search for values fail. */
function findSafely(pages: PageTokens[], options: FindOptions): Findings {
  try {
    return findFields(pages, options);
  } catch {
    return { fields: {}, lines: [], doubts: [], problems: ['The values of this invoice could not be found. Enter them by hand.'] };
  }
}

/** Reads a whole file. Runs inside the worker thread, which can be stopped at any time. */
export async function readDocument(file: Uint8Array, type: FileType, options: ReadOptions): Promise<Reading> {
  const start = performance.now();
  // Late in the time allowed, one look at each page has to be enough.
  const late = () => performance.now() - start > (options.timeoutMs ?? limits.timeoutMs) * 0.5;
  const source = await open(file, type, options.maxPages ?? limits.pages);
  const problems: string[] = [];
  const pages: PageTokens[] = [];
  const pictures = new Map<number, Picture>();
  let engine: Engine | undefined;
  let failure: unknown;
  let count = 0;
  try {
    for (let page = 1; page <= source.count; page++) {
      try {
        let tokens = await source.text(page);
        if (!tokens) {
          engine ??= await Engine.start().catch(() => {
            throw missing;
          });
          const { picture, dpi } = await source.picture(page);
          const outer = page <= 3 || page > source.count - 2;
          const read = await readPicture(engine, page, picture, dpi, !late() && (outer || source.count <= 8));
          tokens = read.tokens;
          if (outer) pictures.set(page, read);
          if (tokens.tokens.length && read.quality < 0.68) problems.push(`Page ${page} is hard to read. Compare its values with the page.`);
        }
        pages.push(tokens);
        count += tokens.tokens.length;
      } catch (error) {
        if (error === missing) throw error;
        failure = error;
        problems.push(`Page ${page} could not be read.`);
      }
      if (count > limits.words) throw new ReadingError('too_large', 'This file has more text than an invoice can have. Send only the pages of the invoice.');
    }
    if (!pages.length) throw failure instanceof ReadingError ? failure : new ReadingError('damaged', 'None of the pages could be read. Ask the sender for a new copy.');
    if (!count) problems.push('No text was found in this file.');

    const recognized = engine !== undefined;
    const find = () => findSafely(pages, { recognized, ourNames: options.ourNames ?? [], ...(options.hints ? { hints: options.hints } : {}) });
    let findings = find();
    if (engine && !late()) {
      if (await lookAtDoubts(engine, findings, pictures)) findings = find();
      await confirm(engine, findings, pictures);
    }
    const fields: Reading['fields'] = {};
    for (const [name, { tokens: _, ...found }] of Object.entries(findings.fields)) fields[name as keyof typeof fields] = found satisfies Found;
    return {
      engine: recognized ? 'ocr' : 'text',
      pages: source.count,
      fields,
      lines: findings.lines,
      words: pages.flatMap((page) => page.tokens.map((token) => wordOf(token, recognized))),
      problems: [...problems, ...(count ? findings.problems : [])],
    };
  } finally {
    await engine?.stop();
    await source.close();
  }
}

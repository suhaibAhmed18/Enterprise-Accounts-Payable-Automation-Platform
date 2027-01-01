import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';

const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const FOLDERS = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' } as const;

/**
 * Files that PDF.js needs, read from its own package and never from a network.
 *
 * Its Liberation fonts are under the GPL, so a product may leave them out. They stand in for Helvetica when
 * a page without usable text is drawn, where a Foxit font does as well.
 */
export class LocalFiles {
  async fetch({ kind, filename }: { kind: keyof typeof FOLDERS; filename: string }): Promise<Uint8Array> {
    const style = /^LiberationSans-(Regular|BoldItalic|Bold|Italic)\.ttf$/.exec(filename)?.[1];
    const name = style ? `FoxitSerif${style === 'Regular' ? '' : style}.pfb` : basename(filename);
    return new Uint8Array(await readFile(join(root, FOLDERS[kind], name)));
  }
}

import { PDFDocument } from 'pdf-lib';
import type { FileType } from './files.js';

/** Puts a picture on a PDF page, so that one viewer shows everything. PDFs stay as they are. */
export async function asPdf(bytes: Buffer, type: FileType): Promise<Uint8Array> {
  if (type === 'application/pdf') return bytes;
  const doc = await PDFDocument.create();
  const pictures = type === 'image/tiff' ? await (await import('./tiff.js')).tiffPages(bytes) : [bytes];
  for (const p of pictures) {
    const picture = type === 'image/jpeg' ? await doc.embedJpg(p) : await doc.embedPng(p);
    // As wide as a letter page, whatever the camera thought.
    const width = 612;
    const height = (picture.height / picture.width) * width;
    doc.addPage([width, height]).drawImage(picture, { x: 0, y: 0, width, height });
  }
  return doc.save();
}

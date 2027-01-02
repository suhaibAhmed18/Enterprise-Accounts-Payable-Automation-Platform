import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { tokensOfText, type Token } from '../src/layout/tokens.js';
import { likeItsTwin } from '../src/ocr/shapes.js';
import { PdfFile } from '../src/pages/pdf.js';
import type { Gray } from '../src/pages/gray.js';

/** A page with some words, as a picture, and where each word stands on it. */
async function page(font: StandardFonts, ...rows: string[]): Promise<{ picture: Gray; tokens: Token[] }> {
  const doc = await PDFDocument.create();
  const face = await doc.embedFont(font);
  const sheet = doc.addPage([612, 792]);
  rows.forEach((row, i) => sheet.drawText(row, { x: 50, y: 720 - i * 24, size: 11, font: face }));
  const pdf = await PdfFile.open(new Uint8Array(await doc.save()));
  const { tokens } = tokensOfText(1, await pdf.text(1));
  const { picture } = await pdf.image(1, 300);
  await pdf.close();
  return { picture, tokens };
}
const ratioFor = ({ picture, tokens }: Awaited<ReturnType<typeof page>>, printed: string, read = printed) => {
  const code = tokens.find((t) => t.text === printed)!;
  const seen = { ...code, text: read };
  return likeItsTwin(picture, tokens.map((t) => (t === code ? seen : t)), [seen]);
};
const WORDS = ['STRANDED SWITCH ACCOUNTS BUSHINGS BRACKETS GAUGE', 'SIGN BIG BAGS SUB BUGS BILLS GOODS SOLID BOLTS GLUE', '156.77 58.91 503.58 2,265.80 86.26 628.22'];

describe('signs that look alike', () => {
  it.each([StandardFonts.Courier, StandardFonts.Helvetica, StandardFonts.TimesRoman, StandardFonts.CourierBold])('are told apart by the rest of a page in %s', async (font) => {
    const sheet = await page(font, ...WORDS, 'S1361497 51361497 B8204 88204 G6117 66117');
    // Read as it is printed, it looks like itself.
    for (const code of ['S1361497', '51361497', 'B8204', '88204', 'G6117', '66117']) expect(ratioFor(sheet, code), code).toBeGreaterThan(1);
    // Read as its twin, it does not.
    for (const [printed, read] of [['S1361497', '51361497'], ['51361497', 'S1361497'], ['B8204', '88204'], ['G6117', '66117']] as const) expect(ratioFor(sheet, printed, read), `${printed} as ${read}`).toBeLessThan(0.8);
  });
  it('say nothing when the page has nothing to compare with', async () => {
    const sheet = await page(StandardFonts.Helvetica, 'Invoice', 'S1361497 174.00');
    expect(ratioFor(sheet, 'S1361497')).toBeNull();
    expect(ratioFor(await page(StandardFonts.Helvetica, ...WORDS, '1347-90'), '1347-90')).toBeNull();
  });
});

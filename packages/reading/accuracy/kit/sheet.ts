import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

export type Face = 'sans' | 'serif' | 'mono';
/** How the text is cut up inside the PDF. Real invoice programs do all three. */
export type Shatter = 'lines' | 'words' | 'letters';

export interface TextStyle {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  align?: 'left' | 'right' | 'center';
  face?: Face;
}

export interface SheetOptions {
  size?: [number, number];
  face?: Face;
  shatter?: Shatter;
}

type Fonts = Record<Face, { plain: PDFFont; bold: PDFFont; italic: PDFFont }>;

const colorOf = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** pdf-lib measures with kerning but draws without it, so the letters are added up one by one. */
const advance = (font: PDFFont, text: string, size: number) => [...text].reduce((sum, letter) => sum + font.widthOfTextAtSize(letter, size), 0);

/** A page to draw invoices on. Points, with the origin at the top left; y is the baseline of text. */
export class Sheet {
  private current: PDFPage;
  private constructor(
    private readonly doc: PDFDocument,
    private readonly fonts: Fonts,
    private readonly size: [number, number],
    private readonly face: Face,
    private readonly shatter: Shatter,
  ) {
    this.current = doc.addPage(size);
  }

  static async create({ size = [612, 792], face = 'sans', shatter = 'lines' }: SheetOptions = {}): Promise<Sheet> {
    const doc = await PDFDocument.create();
    const set = async (plain: StandardFonts, bold: StandardFonts, italic: StandardFonts) => ({
      plain: await doc.embedFont(plain),
      bold: await doc.embedFont(bold),
      italic: await doc.embedFont(italic),
    });
    const fonts: Fonts = {
      sans: await set(StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique),
      serif: await set(StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic),
      mono: await set(StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique),
    };
    return new Sheet(doc, fonts, size, face, shatter);
  }

  get width(): number {
    return this.size[0];
  }
  get height(): number {
    return this.size[1];
  }
  get pages(): number {
    return this.doc.getPageCount();
  }

  nextPage(): void {
    this.current = this.doc.addPage(this.size);
  }

  private font({ bold, italic, face }: TextStyle): PDFFont {
    const set = this.fonts[face ?? this.face];
    return bold ? set.bold : italic ? set.italic : set.plain;
  }

  widthOf(text: string, style: TextStyle = {}): number {
    return advance(this.font(style), text, style.size ?? 9);
  }

  text(x: number, y: number, text: string, style: TextStyle = {}): void {
    if (!text) return;
    const size = style.size ?? 9;
    const font = this.font(style);
    const width = advance(font, text, size);
    let left = style.align === 'right' ? x - width : style.align === 'center' ? x - width / 2 : x;
    const color = colorOf(style.color ?? '#000000');
    const parts = this.shatter === 'lines' ? [text] : this.shatter === 'words' ? text.split(/(?<= )/) : [...text];
    for (const part of parts) {
      if (part.trim()) this.current.drawText(part.trimEnd(), { x: left, y: this.height - y, size, font, color });
      left += advance(font, part, size);
    }
  }

  /** Draws text over several lines and gives back the baseline after the last one. */
  wrap(x: number, y: number, text: string, width: number, style: TextStyle & { leading?: number } = {}): number {
    const leading = style.leading ?? (style.size ?? 9) * 1.25;
    for (const line of this.split(text, width, style)) {
      this.text(x, y, line, style);
      y += leading;
    }
    return y;
  }

  split(text: string, width: number, style: TextStyle = {}): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && this.widthOf(next, style) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  rule(x1: number, y1: number, x2: number, y2: number, thickness = 0.7, color = '#000000'): void {
    this.current.drawLine({
      start: { x: x1, y: this.height - y1 },
      end: { x: x2, y: this.height - y2 },
      thickness,
      color: colorOf(color),
    });
  }

  box(x: number, y: number, w: number, h: number, { fill, stroke, thickness = 0.7 }: { fill?: string; stroke?: string; thickness?: number } = {}): void {
    this.current.drawRectangle({
      x,
      y: this.height - y - h,
      width: w,
      height: h,
      ...(fill ? { color: colorOf(fill) } : {}),
      ...(stroke ? { borderColor: colorOf(stroke), borderWidth: thickness } : {}),
    });
  }

  async save(): Promise<Uint8Array> {
    return this.doc.save();
  }
}

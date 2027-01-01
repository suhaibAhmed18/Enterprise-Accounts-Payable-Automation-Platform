import { lengthOf, type PageTokens, type Token } from '../src/layout/tokens.js';

/** A piece of text at a place on the page, in points. */
export type Text = [x: number, y: number, text: string, size?: number];

/** A page made of pieces of text, as the reader sees it after opening a PDF. */
export function page(texts: Text[], number = 1): PageTokens {
  const tokens: Token[] = texts.flatMap(([x, y, text, size = 9]) => {
    let at = x;
    return text.split(' ').map((word) => {
      const wide = lengthOf(word) * size;
      const token: Token = { text: word, page: number, x: at, right: at + wide, base: y, size, confidence: 1, box: { page: number, x: at / 612, y: (y - size * 0.8) / 792, w: wide / 612, h: size / 792 } };
      at += wide + size * 0.28;
      return token;
    });
  });
  return { page: number, width: 612, height: 792, tokens };
}

import { deflateSync } from 'node:zlib';
import type { Gray } from '../../src/pages/gray.js';

export type Packing = 'none' | 'deflate' | 'fax';

// Run lengths as ITU-T T.4 codes them: 0 to 63, then 64, 128 and so on.
const WHITE = '00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100'.split(' ');
const WHITE_LONG = '11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011'.split(' ');
const BLACK = '0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111'.split(' ');
const BLACK_LONG = '0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101'.split(' ');
const LONGER = '00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111'.split(' ');
const VERTICAL: Record<number, string> = { 0: '1', 1: '011', 2: '000011', 3: '0000011', [-1]: '010', [-2]: '000010', [-3]: '0000010' };

/** Group 4 fax compression, which office scanners use for black and white pages. */
function fax({ width, height, data }: Gray): Buffer {
  const bytes: number[] = [];
  let bits = 0;
  let count = 0;
  const put = (code: string) => {
    for (const bit of code) {
      bits = (bits << 1) | (bit === '1' ? 1 : 0);
      if (++count === 8) {
        bytes.push(bits);
        bits = count = 0;
      }
    }
  };
  const run = (length: number, black: boolean) => {
    while (length >= 2560) {
      put('000000011111');
      length -= 2560;
    }
    if (length >= 1792) {
      const step = Math.floor((length - 1792) / 64);
      put(LONGER[step]!);
      length -= 1792 + step * 64;
    } else if (length >= 64) {
      const step = Math.floor(length / 64);
      put((black ? BLACK_LONG : WHITE_LONG)[step - 1]!);
      length -= step * 64;
    }
    put((black ? BLACK : WHITE)[length]!);
  };
  let above = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(width);
    for (let x = 0; x < width; x++) row[x] = data[y * width + x]! < 128 ? 1 : 0;
    const change = (line: Uint8Array, from: number, color: number) => {
      let x = from;
      while (x < width && line[x] === color) x++;
      return x;
    };
    const nextAbove = (from: number, color: number) => {
      // First change on the line above, to the right, toward the other color.
      let x = from + 1;
      while (x < width && !(above[x] !== color && (x === 0 ? 0 : above[x - 1]) === color)) x++;
      return Math.min(x, width);
    };
    let a0 = -1;
    let color = 0;
    while (a0 < width) {
      const a1 = change(row, Math.max(a0, 0), color);
      const b1 = nextAbove(a0, color);
      const b2 = b1 < width ? change(above, b1, 1 - color) : width;
      if (b2 < a1) {
        put('0001');
        a0 = b2;
      } else if (Math.abs(a1 - b1) <= 3) {
        put(VERTICAL[a1 - b1]!);
        a0 = a1;
        color = 1 - color;
      } else {
        const a2 = a1 < width ? change(row, a1, 1 - color) : width;
        put('001');
        run(a1 - Math.max(a0, 0), color === 1);
        run(a2 - a1, color === 0);
        a0 = a2;
      }
      if (a0 >= width) break;
    }
    above = row;
  }
  put('000000000001000000000001');
  while (count) put('0');
  return Buffer.from(bytes);
}

/** Writes pages into one TIFF, each as a single strip. */
export function tiff(pages: Gray[], dpi: number, packing: Packing = 'deflate', orientation = 1): Uint8Array {
  const parts: Buffer[] = [Buffer.from([0x49, 0x49, 0x2a, 0, 0, 0, 0, 0])];
  let at = 8;
  let link = { part: parts[0]!, offset: 4 };
  for (const page of pages) {
    const raw = packing === 'fax' ? fax(page) : packing === 'deflate' ? deflateSync(page.data) : Buffer.from(page.data);
    const strip = raw.length % 2 ? Buffer.concat([raw, Buffer.from([0])]) : raw;
    const tags: [number, number, number][] = [
      [256, 4, page.width], [257, 4, page.height], [258, 3, packing === 'fax' ? 1 : 8], [259, 3, packing === 'fax' ? 4 : packing === 'deflate' ? 8 : 1],
      [262, 3, packing === 'fax' ? 0 : 1], [273, 4, at], [274, 3, orientation], [277, 3, 1], [278, 4, page.height], [279, 4, raw.length], [282, 5, at + strip.length], [283, 5, at + strip.length], [296, 3, 2],
    ];
    const density = Buffer.alloc(8);
    density.writeUInt32LE(dpi, 0);
    density.writeUInt32LE(1, 4);
    const ifd = Buffer.alloc(2 + tags.length * 12 + 4);
    ifd.writeUInt16LE(tags.length, 0);
    tags.forEach(([tag, type, value], i) => {
      ifd.writeUInt16LE(tag, 2 + i * 12);
      ifd.writeUInt16LE(type, 4 + i * 12);
      ifd.writeUInt32LE(1, 6 + i * 12);
      if (type === 3) ifd.writeUInt16LE(value, 10 + i * 12);
      else ifd.writeUInt32LE(value, 10 + i * 12);
    });
    link.part.writeUInt32LE(at + strip.length + 8, link.offset);
    link = { part: ifd, offset: ifd.length - 4 };
    parts.push(strip, density, ifd);
    at += strip.length + 8 + ifd.length;
  }
  return new Uint8Array(Buffer.concat(parts));
}

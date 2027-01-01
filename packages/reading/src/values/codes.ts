import { parseDate } from './date.js';

/** The checksum every US bank routing number carries. */
export function isRoutingNumber(digits: string): boolean {
  if (!/^\d{9}$/.test(digits) || digits === '000000000') return false;
  const prefix = Number(digits.slice(0, 2));
  // Federal Reserve districts, thrifts, electronic numbers and traveler's checks.
  if (!(prefix <= 12 || (prefix >= 21 && prefix <= 32) || (prefix >= 61 && prefix <= 72) || prefix === 80)) return false;
  const [a, b, c, d, e, f, g, h, i] = [...digits].map(Number) as [number, number, number, number, number, number, number, number, number];
  return (3 * (a + d + g) + 7 * (b + e + h) + (c + f + i)) % 10 === 0;
}

/** A federal tax ID as 12-3456789, or null. Social security numbers are left alone on purpose. */
export function parseTaxId(text: string): string | null {
  const m = /^(\d{2})[-\u2013\u2014 ]?(\d{7})$/.exec(text.trim().replace(/[.,;]+$/, ''));
  return m ? `${m[1]}-${m[2]}` : null;
}

/** A US phone number as 216-555-0142, with its extension if it has one. */
export function parsePhone(text: string): string | null {
  const m = /^(?:\+?1[ .-]?)?\(?([2-9]\d{2})\)?[ ./-]{0,3}([2-9]\d{2})[ .-]{0,3}(\d{4})(?:[ ,]*(?:ext?\.?|x|extension)[ .:]*(\d{1,6}))?$/i.exec(text.trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/[.,;|]+$/, ''));
  return m ? `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ext. ${m[4]}` : ''}` : null;
}

export function parseEmail(text: string): string | null {
  const m = /^[<(]?([a-z0-9][a-z0-9._%+-]*@[a-z0-9][a-z0-9.-]*\.[a-z]{2,})[>).,;]*$/i.exec(text.trim().replace(/^(?:e-?mail|mailto):/i, ''));
  return m ? m[1]!.toLowerCase() : null;
}

/** The part of a web or mail address that carries the company's name: billing@acme-supply.com gives acmesupply. */
export function siteName(text: string): string | null {
  const host = /@([a-z0-9.-]+\.[a-z]{2,})/i.exec(text)?.[1] ?? /(?:https?:\/\/|www\.)([a-z0-9.-]+\.[a-z]{2,})/i.exec(text)?.[1] ?? /^([a-z0-9-]+\.(?:com|net|org|biz|us|co|io))[/.,;]*$/i.exec(text)?.[1];
  if (!host) return null;
  const parts = host.toLowerCase().replace(/^www\./, '').split('.');
  const name = parts.at(-2)!.replace(/[^a-z0-9]/g, '');
  return /^(?:gmail|yahoo|outlook|hotmail|aol|icloud|comcast|verizon|att|msn|live|sbcglobal)$/.test(name) ? null : name;
}

/** Invoice and order numbers: short, with at least one digit, and not a date, an amount or a phone number. */
export function looksLikeCode(text: string): boolean {
  if (!/^[#A-Za-z0-9][A-Za-z0-9#/_.&\\-]{0,29}$/.test(text) || !/\d/.test(text)) return false;
  if (parseDate(text)) return false;
  if (/^\d+\.\d{2}$/.test(text)) return false;
  return !isPhoneLike(text);
}

export const isPhoneLike = (text: string) => /^\(?\d{3}\)?[.-]\d{3}[.-]\d{4}$/.test(text);

/** AB-10442 becomes AA-99999, so the next number of the same supplier can be told from other numbers. */
export const shapeOf = (text: string) => text.replace(/[A-Z]/g, 'A').replace(/[a-z]/g, 'a').replace(/\d/g, '9');

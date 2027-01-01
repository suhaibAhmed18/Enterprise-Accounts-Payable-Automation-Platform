import { cellOf, textOf, type Cell } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import { parseAmount } from '../values/amount.js';
import { parsePhone } from '../values/codes.js';
import { parseDate } from '../values/date.js';
import type { Context } from './context.js';
import { nameKey } from './words.js';

/** The legal form at the end of a company name. */
export const LEGAL = /\b(?:inc|incorporated|llc|l\.l\.c|llp|l\.l\.p|lp|ltd|limited|corp|corporation|co|company|pllc|p\.c|n\.a|plc|gmbh)\b\.?,?$/i;
/** Words that company names are made of. */
export const TRADE =
  /\b(?:supply|supplies|supplier|services?|group|industries|industrial|systems?|solutions?|associates|partners|distributors?|distributing|distribution|manufacturing|mfg|materials|products|foods?|produce|construction|contractors?|contracting|electric(?:al)?|plumbing|mechanical|hvac|landscaping|trucking|transport(?:ation)?|logistics|freight|express|rentals?|equipment|tools?|printing|press|graphics|designs?|studios?|consulting|consultants|law|attorneys|staffing|cleaning|janitorial|uniforms?|linen|chemicals?|labs?|laborator(?:y|ies)|scientific|medical|pharma(?:cy|ceuticals)?|technolog(?:y|ies)|software|networks?|communications|telecom|energy|power|utilit(?:y|ies)|water|waste|recycling|steel|metals?|lumber|hardware|concrete|paving|roofing|paper|packaging|office|security|engineering|architects?|media|marketing|hosting|data|brothers|bros|sons|& co|farms?|dairy|bakery|seafood|coffee|roasters|brewing|wholesale|trading|enterprises|holdings|international|america|usa|works|shop|center|agency|bureau|district|cooperative|co-op)\b/i;
export const TITLES = /^(?:(?:tax|sales|freight|commercial|service|original|final|customer|progress|rental)? ?(?:invoice|bill|statement|receipt)(?: of account)?|credit ?(?:memo|note|memorandum)?|page.*|original|duplicate|copy|paid|past due|thank you.*|remittance.*|statement.*|packing slip|customer copy|office copy|file copy|united states|usa|u\.?s\.?a\.?|confidential|draft|attorneys at law|.*@.*|www\..*|http.*)$/i;
const STREET = /^(?:\d+[a-z]?[ -].*\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|pkwy|parkway|hwy|highway|ct|court|pl|place|cir|circle|ter|terrace|route|rte|plaza|sq|square|loop|trail|trl|pike|row|center|suite|ste|unit|floor)\b.*|p\.? ?o\.? ?box.*|(?:suite|ste|unit|floor|dept|department|bldg|building|lockbox|attn|c\/o)\b.*|\d+ [nsew]\.? .*|\d{2,5} [a-z]+(?: [a-z0-9]+){0,4})$/i;
const STATE = 'A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|P[AR]|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]';
const CITY = new RegExp(`\\b(?:${STATE})\\.? +\\d{5}(?:-\\d{4})?\\b|,\\s*(?:${STATE})$|\\b\\d{5}-\\d{4}$`);

export const isAddressLine = (text: string) => STREET.test(text.trim()) || CITY.test(text);

/** Cuts "Acme Corp | 12 Main St | Ohio" and the like at its marks and where the address begins. */
export function pieces(cell: Cell): Cell[] {
  const parts: Token[][] = [[]];
  cell.tokens.forEach((token, i) => {
    const part = parts.at(-1)!;
    const startsAddress = /^(?:\d{2,5}|P\.?O\.?)$/i.test(token.text) && part.length > 0 && !/^\d/.test(part[0]!.text);
    if (/^[|\u00b7\u2022\u2013~*]$/.test(token.text)) parts.push([]);
    else if (startsAddress && isAddressLine(textOf(cell.tokens.slice(i)))) parts.push([token]);
    else part.push(token);
  });
  return parts.filter((p) => p.length).map((p) => cellOf(p, cell.row, cell.index));
}

/** Whether a text can be the name of a company at all. */
export const isName = (text: string) => {
  const clean = text.trim();
  return nameKey(clean).length >= 3 && clean.length <= 60 && /[a-z]{2}/i.test(clean) && !TITLES.test(clean) && !isAddressLine(clean) && !parsePhone(clean) && !parseDate(clean) && !parseAmount(clean) && (clean.match(/\d/g)?.length ?? 0) <= clean.length / 4;
};
/** Where a company name in a line ends, when more follows it in the same cell. */
export const nameText = (cell: Cell) => cell.text.replace(/\s*[,;:|]+$/, '').replace(/\s+\(?(?:fein|ein|tax id).*$/i, '');

/** Whether a name and a web address belong together: "Blue Ridge Produce" and blueridgeproduce.com. */
export function fitsSite(name: string, site: string): boolean {
  const words = nameKey(name).split(' ').filter((w) => w !== 'and');
  const joined = words.join('');
  if (!joined || site.length < 3) return false;
  if (joined === site || (site.length >= 5 && joined.includes(site)) || (joined.length >= 5 && site.includes(joined))) return true;
  const initials = words.map((w) => w[0]).join('');
  if (words.length >= 2 && (site === initials || site.startsWith(initials + words.at(-1)!.slice(1)))) return true;
  // Each part of the address starts a word of the name, in order: trihbearing, lakeshoreind.
  let rest = site;
  let used = 0;
  for (const word of words) {
    let length = 0;
    while (length < Math.min(word.length, rest.length) && word[length] === rest[length]) length++;
    if (length >= 3 || (length === word.length && length > 1)) {
      rest = rest.slice(length);
      used += length;
    }
  }
  return used >= 5 && used >= site.length * 0.6;
}

/** A name over an address, left or centered, is a letterhead. */
export function addressUnder(context: Context, cell: Cell): boolean {
  for (let i = cell.row.index + 1, seen = 0; i < context.rows.length && seen < 3; i++, seen++) {
    const row = context.rows[i]!;
    if (row.page !== cell.page || row.base - cell.base > 5 * cell.size) return false;
    const line = row.cells.find((c) => Math.abs(c.x - cell.x) < 1.5 * c.size || Math.abs(c.x + c.right - cell.x - cell.right) < 3 * c.size || Math.abs(c.right - cell.right) < c.size);
    if (line && pieces(line).some((p) => isAddressLine(p.text) || p.text.split(/,\s*/).some(isAddressLine))) return true;
  }
  return false;
}

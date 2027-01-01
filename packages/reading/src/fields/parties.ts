import type { Cell, Row } from '../layout/rows.js';
import { cellOf, textOf } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import type { FieldName } from '../types.js';
import { parseAmount } from '../values/amount.js';
import { parseEmail, parsePhone, siteName } from '../values/codes.js';
import { parseDate } from '../values/date.js';
import { valueOf, type Values } from './candidates.js';
import type { Context } from './context.js';
import type { Kind, Label } from './labels.js';
import { roleOf } from './roles.js';
import { likeness, nameKey, nearlySame, phraseOf, sameCompany } from './words.js';

/** The lines under or beside a label such as "Bill to". */
export interface Block {
  kind: Kind;
  label: Label;
  lines: Cell[];
}

const LEGAL = /\b(?:inc|incorporated|llc|l\.l\.c|llp|l\.l\.p|lp|ltd|limited|corp|corporation|co|company|pllc|p\.c|n\.a|plc|gmbh)\b\.?,?$/i;
const TRADE =
  /\b(?:supply|supplies|supplier|services?|group|industries|industrial|systems?|solutions?|associates|partners|distributors?|distributing|distribution|manufacturing|mfg|materials|products|foods?|produce|construction|contractors?|contracting|electric(?:al)?|plumbing|mechanical|hvac|landscaping|trucking|transport(?:ation)?|logistics|freight|express|rentals?|equipment|tools?|printing|press|graphics|designs?|studios?|consulting|consultants|law|attorneys|staffing|cleaning|janitorial|uniforms?|linen|chemicals?|labs?|laborator(?:y|ies)|scientific|medical|pharma(?:cy|ceuticals)?|technolog(?:y|ies)|software|networks?|communications|telecom|energy|power|utilit(?:y|ies)|water|waste|recycling|steel|metals?|lumber|hardware|concrete|paving|roofing|paper|packaging|office|security|engineering|architects?|media|marketing|hosting|data|brothers|bros|sons|& co|farms?|dairy|bakery|seafood|coffee|roasters|brewing|wholesale|trading|enterprises|holdings|international|america|usa|works|shop|center|agency|bureau|district|cooperative|co-op)\b/i;
const TITLES = /^(?:(?:tax|sales|freight|commercial|service|original|final|customer|progress|rental)? ?(?:invoice|bill|statement|receipt)(?: of account)?|credit ?(?:memo|note|memorandum)?|page.*|original|duplicate|copy|paid|past due|thank you.*|remittance.*|statement.*|packing slip|customer copy|office copy|file copy|united states|usa|u\.?s\.?a\.?|confidential|draft|attorneys at law|.*@.*|www\..*|http.*)$/i;
const STREET = /^(?:\d+[a-z]?[ -].*\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|pkwy|parkway|hwy|highway|ct|court|pl|place|cir|circle|ter|terrace|route|rte|plaza|sq|square|loop|trail|trl|pike|row|center|suite|ste|unit|floor)\b.*|p\.? ?o\.? ?box.*|(?:suite|ste|unit|floor|dept|department|bldg|building|lockbox|attn|c\/o)\b.*|\d+ [nsew]\.? .*|\d{2,5} [a-z]+(?: [a-z0-9]+){0,4})$/i;
const STATE = 'A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|P[AR]|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]';
const CITY = new RegExp(`\\b(?:${STATE})\\.? +\\d{5}(?:-\\d{4})?\\b|,\\s*(?:${STATE})$|\\b\\d{5}-\\d{4}$`);

export const isAddressLine = (text: string) => STREET.test(text.trim()) || CITY.test(text);

/** Cuts "Acme Corp | 12 Main St | Ohio" and the like at its marks and where the address begins. */
function pieces(cell: Cell): Cell[] {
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

/** Collects the lines that belong to a label. */
export function blockOf(context: Context, label: Label): Block {
  const { cell } = label;
  const lines: Cell[] = [];
  const inline = cell.tokens.slice(label.to);
  const next = cell.row.cells[cell.index + 1];
  const own = context.labelsOf.get(cell.row)!;
  let left = label.x;
  let right = Infinity;
  if (inline.length && !own.some((l) => l.cell === cell && l.from >= label.to)) {
    lines.push(cellOf(inline, cell.row, cell.index));
    left = inline[0]!.x;
  } else if (next && !own.some((l) => l.cell === next) && next.x - label.right < 7 * cell.size && !under(context, label.x, cell.row, cell.size)) {
    lines.push(next);
    left = next.x;
  }
  const beside = cell.row.cells.find((c) => c.x > Math.max(label.right, lines[0]?.right ?? 0) + cell.size);
  if (beside) right = beside.x;
  let last = cell.row;
  for (let i = cell.row.index + 1; i < context.rows.length && lines.length < 8; i++) {
    const row = context.rows[i]!;
    if (row.page !== cell.page || row.base - last.base > 2.6 * Math.max(row.size, cell.size)) break;
    const line = row.cells.find((c) => Math.abs(c.x - left) < 1.6 * c.size || (!lines.length && c.x >= label.x - 2 * c.size && c.x < Math.min(right, label.right + 6 * c.size))) ?? row.cells.find((c) => c.x > left - 2 * c.size && c.x < left + 4 * c.size && c.x < right && lines.length === 0);
    if (!line) {
      // Another column may have a line in between.
      if (row.base - last.base > 1.9 * cell.size) break;
      continue;
    }
    const first = context.labelsOf.get(row)!.find((l) => l.cell === line && l.from === 0);
    if (first && !/^(?:attn|attention|phone|tel|email|fax|contact|t|p|e|f)$/.test(first.phrase)) break;
    if (!lines.length) left = line.x;
    lines.push(line);
    last = row;
  }
  return { kind: label.kind, label, lines };
}

/** True when there is text right under a place. */
const under = (context: Context, x: number, row: Row, size: number) => {
  const next = context.rows[row.index + 1];
  return !!next && next.page === row.page && next.base - row.base < 1.8 * Math.max(size, next.size) && next.cells.some((c) => Math.abs(c.x - x) < 1.2 * c.size);
};

const isName = (text: string) => {
  const clean = text.trim();
  return clean.length >= 3 && clean.length <= 60 && /[a-z]{2}/i.test(clean) && !TITLES.test(clean) && !isAddressLine(clean) && !parsePhone(clean) && !parseDate(clean) && !parseAmount(clean) && (clean.match(/\d/g)?.length ?? 0) <= clean.length / 4;
};
const isPersonLine = (text: string) => /^(?:attn|attention|c\/o|care of|accounts? payable|ap department|a\/p|accounting(?: dep.*)?|customer (?:no|number|id|#).*|account.*)\b/i.test(text.trim());

/** Where a company name in a line ends, when more follows it in the same cell. */
const nameText = (cell: Cell) => cell.text.replace(/\s*[,;:|]+$/, '').replace(/\s+\(?(?:fein|ein|tax id).*$/i, '');

export interface Parties {
  fields: Values;
  /** Cells of the buyer and the delivery address. */
  buyers: Set<Cell>;
  blocks: Block[];
}

interface Name {
  cell: Cell;
  text: string;
  score: number;
  /** Separate reasons to believe it. */
  signs: number;
  misread?: boolean;
}

export function readParties(context: Context, goods: Set<Row>): Parties {
  const fields: Parties['fields'] = {};
  const blocks = context.labels
    .filter((l) => ['billTo', 'shipTo', 'remitTo', 'from'].includes(l.kind) && l.leads && !goods.has(l.cell.row))
    .map((label) => blockOf(context, label))
    .filter((block) => block.lines.length);
  const buyers = new Set<Cell>();
  for (const block of blocks) if (block.kind === 'billTo' || block.kind === 'shipTo') for (const line of block.lines) buyers.add(line);

  const put = (name: FieldName, value: string, cells: Cell[], confidence: number) => {
    fields[name] = valueOf(value, confidence, cells.flatMap((c) => c.tokens));
  };

  const buyer = readBuyer(context, blocks);
  if (buyer) put('billTo', buyer.text, [buyer.cell], buyer.score);
  const buyerNames = [...context.ourNames, ...(buyer ? [buyer.text] : []), ...blocks.filter((b) => b.kind === 'shipTo').flatMap((b) => b.lines.slice(0, 1).map((l) => l.text))];
  const isBuyer = (text: string) => buyerNames.some((name) => sameCompany(name, text));
  // The buyer's address can also stand on its own, as in a window envelope.
  for (const row of context.rows) {
    for (const cell of row.cells) {
      if (buyers.has(cell) || !isBuyer(cell.text)) continue;
      buyers.add(cell);
      for (let i = row.index + 1; i < context.rows.length && i < row.index + 5; i++) {
        const line = context.rows[i]!.cells.find((c) => c.page === cell.page && Math.abs(c.x - cell.x) < c.size * 0.8);
        if (!line || !(isAddressLine(line.text) || isPersonLine(line.text))) break;
        buyers.add(line);
      }
    }
  }

  const supplier = readSupplier(context, goods, blocks, buyers, isBuyer);
  if (supplier) put('supplierName', supplier.text, [supplier.cell], supplier.score);
  if (!buyer) {
    // A name over an address that is not the supplier's can only be the buyer, as in a window envelope.
    const other = context.pages[0]?.rows.slice(0, 60).flatMap((row) => (goods.has(row) ? [] : row.cells)).find((cell) => isName(cell.text) && !isPersonLine(cell.text) && addressUnder(context, cell) && (!supplier || !sameCompany(cell.text, supplier.text)) && !context.labelsOf.get(cell.row)!.some((l) => l.cell === cell));
    if (other) put('billTo', nameText(other), [other], 0.7);
  }
  readContacts(context, goods, buyers, supplier, put);
  return { fields, buyers, blocks };
}

function readBuyer(context: Context, blocks: Block[]): { text: string; cell: Cell; score: number } | null {
  const ours = (text: string) => context.ourNames.some((name) => sameCompany(name, text));
  let best: { text: string; cell: Cell; score: number } | null = null;
  const offer = (cell: Cell, score: number) => {
    if (!best || score > best.score) best = { text: nameText(cell), cell, score };
  };
  for (const block of blocks) {
    if (block.kind !== 'billTo' && block.kind !== 'shipTo') continue;
    const names = block.lines.slice(0, 4).filter((line) => isName(line.text) && !isPersonLine(line.text));
    const first = names[0];
    if (!first) continue;
    const known = block.lines.find((line) => ours(line.text));
    const address = block.lines.some((line) => isAddressLine(line.text));
    const base = block.kind === 'billTo' ? block.label.strength : 0.6;
    if (known) offer(known, block.kind === 'billTo' ? 0.97 : 0.8);
    else offer(first, base * (address ? 0.96 : 0.7) * (context.ourNames.length && block.kind === 'shipTo' ? 0.8 : 1));
  }
  if (!best || (best as { score: number }).score < 0.9) {
    for (const row of context.rows) for (const cell of row.cells) if (ours(cell.text) && cell.tokens.length <= 8) offer(cell, 0.9);
  }
  return best;
}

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

function readSupplier(context: Context, goods: Set<Row>, blocks: Block[], buyers: Set<Cell>, isBuyer: (text: string) => boolean): Name | null {
  const sites = new Set<string>();
  const buyerSites = new Set<string>();
  for (const row of context.rows) {
    for (const cell of row.cells) {
      for (const token of cell.tokens) {
        const site = siteName(token.text);
        if (site) (buyers.has(cell) ? buyerSites : sites).add(site);
      }
    }
  }
  const remit = new Map<Cell, Block>();
  for (const block of blocks) if (block.kind === 'remitTo' || block.kind === 'from') for (const line of block.lines.slice(0, 2)) remit.set(line, block);

  const names: Name[] = [];
  const pagesSeen = context.pages;
  for (const page of pagesSeen) {
    for (const row of page.rows) {
      if (goods.has(row)) continue;
      for (const whole of row.cells) {
        if (buyers.has(whole)) continue;
        for (const cell of pieces(whole)) {
          const block = remit.get(whole);
          const labels = context.labelsOf.get(row)!.filter((l) => l.cell === whole);
          const text = nameText(cell);
          if (!isName(text) || isBuyer(text) || roleOf(phraseOf(cell.tokens, context.recognized))) continue;
          if (labels.some((l) => l.from === 0 && l.to >= whole.tokens.length)) continue;
          if (labels.length && !block && labels[0]!.from === 0 && labels[0]!.kind !== 'from' && labels[0]!.kind !== 'remitTo') continue;
          const clean = block && labels[0]?.from === 0 && labels[0].cell === whole && block.lines[0] !== whole ? cellOf(whole.tokens.slice(labels[0].to), row) : cell;
          const value = nameText(clean);
          if (!value || !isName(value)) continue;
          const words = value.split(/\s+/);
          if (words.length > 9 || (/[.!?]$/.test(value) && !LEGAL.test(value))) continue;
          let score = 0;
          let signs = 0;
          const bigger = clean.size / context.size;
          score += Math.min(1, Math.max(0, bigger - 1) * 0.9);
          if (bigger >= 1.25 && row.page === 1) signs++;
          if (LEGAL.test(value)) {
            score += 0.6;
            signs++;
          } else if (TRADE.test(value)) {
            score += 0.35;
            signs += 0.5;
          }
          const place = row.base / page.height;
          if (row.page === 1 && place < 0.3) score += 0.45 * (1 - place / 0.3) + 0.15;
          if (addressUnder(context, clean)) {
            score += 0.5;
            signs++;
          }
          const own = [...sites].filter((site) => !buyerSites.has(site));
          if (own.some((site) => fitsSite(value, site))) {
            score += 1;
            signs += 1.5;
          }
          if (block) {
            score += block.kind === 'from' ? 1 : block.lines[0] === whole || block.lines[0] === clean ? 0.7 : 0.1;
            signs++;
          }
          if (/^[a-z]/.test(value)) score -= 0.5;
          if (/\b(?:please|thank|your|our|this|the following|for|with|are|is|be|to)\b/i.test(value) && !LEGAL.test(value)) score -= 0.9;
          // "Fastencr" beside fastener.com: the name was misread.
          const joined = nameKey(value).replaceAll(' ', '');
          const misread = context.recognized && (own.some((site) => (!joined.includes(site) && !site.includes(joined) && likeness(joined, site) > 0.75) || (site.startsWith(joined) && site.length > joined.length + 3)) || brokenOff(clean));
          names.push({ cell: clean, text: value, score, signs, misread });
        }
      }
    }
  }
  if (!names.length) return null;
  // The same name in several places is the strongest sign of all.
  const groups: Name[][] = [];
  for (const name of names.sort((a, b) => b.score - a.score)) {
    const group = groups.find((g) => sameCompany(g[0]!.text, name.text));
    if (group) group.push(name);
    else groups.push([name]);
  }
  const ranked = groups
    .map((group) => {
      const best = { ...group[0]! };
      if (group.length > 1) {
        best.score += 0.5;
        best.signs += 1;
        // A heading in capitals and the plain name elsewhere are one company; the legal form is worth keeping.
        const full = group.find((n) => LEGAL.test(n.text) && !LEGAL.test(best.text) && n.signs >= 1);
        if (full) Object.assign(best, { cell: full.cell, text: full.text });
      }
      best.signs = Math.max(...group.map((n) => n.signs)) + (group.length > 1 ? 1 : 0);
      return best;
    })
    .sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  const lead = first!.score - (second?.score ?? 0);
  let sure = first!.signs >= 3 ? 0.97 : first!.signs >= 2 ? 0.93 : first!.signs >= 1.5 ? 0.86 : first!.signs >= 1 ? 0.7 : 0.45;
  if (lead < 0.25) sure *= 0.72;
  else if (lead < 0.45) sure *= 0.9;
  if (first!.misread) sure *= 0.75;
  return { ...first!, score: sure };
}

/** True when a large line goes on after a gap, as when a word of a heading was not recognized. */
function brokenOff(cell: Cell): boolean {
  const next = cell.row.cells[cell.index + 1];
  return !!next && Math.abs(next.size / cell.size - 1) < 0.2 && next.x - cell.right < 9 * cell.size && !TITLES.test(next.text) && !/\d/.test(next.text);
}

/** What mail addresses of companies begin with, to notice "biling@". */
const MAILBOXES = ['billing', 'accounting', 'accounts', 'invoices', 'invoice', 'invoicing', 'receivables', 'receivable', 'payables', 'sales', 'orders', 'office', 'support', 'service', 'remittance', 'finance', 'contact', 'hello'];
const misspelled = (mail: string) => {
  const box = mail.split('@')[0]!;
  return !MAILBOXES.includes(box) && MAILBOXES.some((known) => known.length > 4 && nearlySame(known, box));
};

/** A name over an address, left or centered, is a letterhead. */
function addressUnder(context: Context, cell: Cell): boolean {
  for (let i = cell.row.index + 1, seen = 0; i < context.rows.length && seen < 3; i++, seen++) {
    const row = context.rows[i]!;
    if (row.page !== cell.page || row.base - cell.base > 5 * cell.size) return false;
    const line = row.cells.find((c) => Math.abs(c.x - cell.x) < 1.5 * c.size || Math.abs(c.x + c.right - cell.x - cell.right) < 3 * c.size || Math.abs(c.right - cell.right) < c.size);
    if (line && pieces(line).some((p) => isAddressLine(p.text) || p.text.split(/,\s*/).some(isAddressLine))) return true;
  }
  return false;
}

type Put = (name: FieldName, value: string, cells: Cell[], confidence: number) => void;

/** Mail and phone of the supplier, never those of the buyer. */
function readContacts(context: Context, goods: Set<Row>, buyers: Set<Cell>, supplier: Name | null, put: Put): void {
  const mails: { value: string; cell: Cell; score: number }[] = [];
  const phones: { value: string; cell: Cell; score: number }[] = [];
  const far = (cell: Cell) => {
    if (!supplier || supplier.cell.page !== cell.page) return 40;
    return Math.hypot((cell.x - supplier.cell.x) / 3, cell.base - supplier.cell.base) / context.size;
  };
  for (const row of context.rows) {
    if (goods.has(row)) continue;
    for (const cell of row.cells) {
      const buyer = buyers.has(cell) || nearBuyer(cell, buyers);
      cell.tokens.forEach((token, i) => {
        const value = parseEmail(token.text);
        if (value) {
          const site = siteName(value);
          const fits = !!site && !!supplier && fitsSite(supplier.text, site);
          const ours = !!site && context.ourNames.some((name) => fitsSite(name, site));
          const odd = context.recognized && (misspelled(value) || (!!site && !fits && !!supplier && likeness(nameKey(supplier.text).replaceAll(' ', ''), site) > 0.7));
          const score = ours || buyer ? 0.2 : odd ? 0.5 : fits ? 0.97 : 0.72;
          mails.push({ value, cell: cellOf([token], row, cell.index), score });
        }
        for (const count of [4, 3, 2, 1]) {
          const part = cell.tokens.slice(i, i + count);
          if (part.length < count) continue;
          const phone = parsePhone(part.map((t) => t.text).join(' '));
          if (!phone) continue;
          const label = context.labelsOf.get(row)!.filter((l) => l.right <= token.x + 1 && (l.cell === cell || l.cell.index === cell.index - 1)).at(-1);
          // "T 216-555-0100  F 216-555-0101", and heads with the numbers below them.
          const letter = /^\(?([tpfomc])[.:)]?$/i.exec(cell.tokens[i - 1]?.text ?? '')?.[1]?.toLowerCase();
          const over = label ? undefined : labelOver(context, cell);
          if (letter === 'f' || over === 'fax') break;
          // Ten digits in a row next to "Invoice number" are no phone number.
          if (!/\D/.test(part[0]!.text) && count === 1 && label?.kind !== 'phone' && over !== 'phone') break;
          if (label?.kind === 'fax' || (label && label.kind !== 'phone' && label.kind !== 'from' && label.kind !== 'email' && label.cell === cell && label.to === i)) break;
          // "216-555-0101 fax" has its label behind it.
          const behind = cell.tokens[i + count]?.text ?? '';
          if (/^\(?(?:fax|facsimile|f)\)?[.,;]?$/i.test(behind) && label?.kind !== 'phone' && !cell.tokens.slice(i + count + 1).some((t) => /\d{3}/.test(t.text))) break;
          const distance = far(cell);
          const score = buyer ? 0.2 : over === 'phone' ? 0.9 : distance < 9 ? 0.94 : distance < 16 ? 0.86 : label?.kind === 'phone' ? 0.74 : 0.6;
          phones.push({ value: phone, cell: cellOf(part, row, cell.index), score });
          break;
        }
      });
    }
  }
  const choose = (list: typeof mails, name: FieldName) => {
    const values = new Map<string, { value: string; cell: Cell; score: number }>();
    for (const item of list) {
      const old = values.get(item.value);
      if (!old || item.score > old.score) values.set(item.value, { ...item, score: Math.min(0.97, Math.max(item.score, old ? old.score + 0.05 : 0)) });
    }
    const sorted = [...values.values()].sort((a, b) => b.score - a.score);
    const [first, second] = sorted;
    if (!first || first.score < 0.3) return;
    // The only one on the page that is not the buyer's.
    if ((!second || second.score < 0.3) && first.score > 0.55) first.score = Math.max(first.score, 0.84);
    put(name, first.value, [first.cell], first.score * (second && second.score > first.score - 0.06 ? 0.75 : 1));
  };
  choose(mails, 'supplierEmail');
  choose(phones, 'supplierPhone');
}

/** The kind of label in the row above a place, when it stands right over it. */
function labelOver(context: Context, cell: Cell): Kind | undefined {
  const above = context.rows[cell.row.index - 1];
  if (!above || above.page !== cell.page || cell.base - above.base > 2.5 * cell.size) return undefined;
  return context.labelsOf.get(above)!.find((l) => l.x < cell.right && l.right > cell.x && l.to === l.cell.tokens.length)?.kind;
}

/** Lines right under the buyer's address belong to it. */
function nearBuyer(cell: Cell, buyers: Set<Cell>): boolean {
  for (const buyer of buyers) if (buyer.page === cell.page && cell.base > buyer.base && cell.base - buyer.base < 2 * cell.size && Math.abs(buyer.x - cell.x) < 2 * cell.size) return true;
  return false;
}

export const phraseIn = (context: Context, cell: Cell) => phraseOf(cell.tokens, context.recognized);

import { cellOf, type Cell, type Row } from '../layout/rows.js';
import type { FieldName } from '../types.js';
import { parseEmail, parsePhone, siteName } from '../values/codes.js';
import { valueOf, type Values } from './candidates.js';
import type { Context } from './context.js';
import type { Kind, Label } from './labels.js';
import { addressUnder, fitsSite, isAddressLine, isName, nameText } from './names.js';
import { readSupplier, type Name } from './supplier.js';
import { likeness, looksSame, nameKey, nearlySame, sameCompany } from './words.js';

/** The lines under or beside a label such as "Bill to". */
export interface Block {
  kind: Kind;
  label: Label;
  lines: Cell[];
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

const isPersonLine = (text: string) => /^(?:attn|attention|c\/o|care of|accounts? payable|ap department|a\/p|accounting(?: dep.*)?|customer (?:no|number|id|#).*|account.*)\b/i.test(text.trim());

export interface Parties {
  fields: Values;
  /** Cells of the buyer and the delivery address. */
  buyers: Set<Cell>;
  blocks: Block[];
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
  // In a scan our own name is known better than it was read: "Hartwcll Foods" is Hartwell Foods.
  const spelled = (text: string) => (context.recognized ? context.ourNames.find((name) => nameKey(name) !== nameKey(text) && nameKey(name).length > 5 && Math.max(likeness(nameKey(name), nameKey(text)), likeness(name.toLowerCase(), text.toLowerCase())) > 0.7) : undefined) ?? text;
  let best: { text: string; cell: Cell; score: number } | null = null;
  const offer = (cell: Cell, score: number) => {
    if (!best || score > best.score) best = { text: spelled(nameText(cell)), cell, score };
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

/** What mail addresses of companies begin with, to notice "biling@". */
const MAILBOXES = ['billing', 'accounting', 'accounts', 'invoices', 'invoice', 'invoicing', 'receivables', 'receivable', 'payables', 'sales', 'orders', 'office', 'support', 'service', 'remittance', 'finance', 'contact', 'hello'];
const ENDINGS = /\.(?:com|net|org|biz|us|io|co|gov|edu|info|coop|inc|llc|pro|shop|store|ai|app|tech|energy|solutions|services|group|supply|law|cpa|build|farm)$/;
const misspelled = (mail: string) => {
  const box = mail.split('@')[0]!;
  if (!ENDINGS.test(mail)) return true;
  return !MAILBOXES.includes(box) && MAILBOXES.some((known) => known.length > 4 && (nearlySame(known, box) || looksSame(known, box)));
};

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

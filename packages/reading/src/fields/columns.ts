import type { Row } from '../layout/rows.js';
import type { Token } from '../layout/tokens.js';
import { parseAmount } from '../values/amount.js';
import { amountsIn } from './numbers.js';
import { headWord, phraseOf } from './words.js';

export type ColumnKind = 'line' | 'item' | 'description' | 'quantity' | 'ordered' | 'unit' | 'price' | 'discount' | 'tax' | 'amount' | 'date' | 'other';

export interface Column {
  kind: ColumnKind;
  phrase: string;
  x: number;
  right: number;
  /** Where the column begins and ends, set from the white space between the values. */
  from: number;
  to: number;
}

export interface TableHead {
  rows: Row[];
  columns: Column[];
}

const KINDS: [ColumnKind, string][] = [
  ['amount', '(?:extended |ext |line |net |total |gross |billed |invoice |item |your |job )?(?:amount|amt|total|extension|ext|extended|charges?|line total|value)(?: ?(?:usd|due|billed|us))?|(?:extended|ext|total|net|line|your) (?:price|cost)|credit|credit amount|fee|fees|subtotal|sub total|price extension|total amount|total charge|current charges?|net extension|price total|dollars'],
  ['price', '(?:unit |net |your |sale |sales |sell |selling |each |list |item |base |contract |customer |rental |hourly |daily |billing |bill |labor |discounted )?(?:price|cost|rate|prc)(?: ?(?:each|ea|per unit|/unit|/hr|/hour|per hour|/ea|usd|per each|unit))?|each|unit (?:price|cost|rate|amount|amt|charge)|unit price/rate|price/rate|rate/price|price/unit|cost/unit|rate/hr|per unit|hr rate|hours? rate|cost ea|price per|unit prc'],
  ['quantity', '(?:qty|quantity|quan|qnty)(?: ?(?:shipped|ship|shpd|shp|invoiced|inv|billed|delivered|deliv|returned|used|sold|hrs|/hrs|hours|/hours|units|/units))?|(?:shipped|ship|shp|shpd|invoiced|billed|delivered|returned|net|actual) ?(?:qty|quantity|weight|wt|units)?|hours|hrs|hrs/qty|units?/hours|qty/hours|hours/qty|hours / qty|qty / hours|qty/hrs|units|days|cases|pieces|pcs|gallons|gals?|tons|yards|copies|sheets|no of units|usage|users?|seats|licenses|(?:total|regular|reg|billable|billed) (?:hours|hrs)|net (?:weight|wt)|qty usd?|count|months|weeks|nights|miles|loads|impressions|no of (?:pieces|days|hours)'],
  ['ordered', '(?:qty |quantity )?(?:ordered|order|ord|ordrd|back ?ordered|back ?order|b/o|bo|open|backord|bkord|allocated|balance)(?: ?(?:qty|quantity|ord|ordered))?|previously shipped'],
  ['item', '(?:item|part|product|prod|catalog|cat|cat\\.|stock|style|material|mat|sku|article|mfg|mfr|our|vendor|inventory|model|order|service|manufacturer|supplier|customer|cust|commodity|job|plu|reference)(?: part| item| product| stock)? ?(?:number|no|#|num|nbr|code|id)|sku|sku ?#|upc|ndc|part|item|code|product id|catalog|plu|item/part|part/item|stock|model|p/n|isbn|cpt|cpt code|proc code|item sku'],
  ['description', '(?:item|part|product|stock|sku|catalog)(?: ?(?:number|no|#|code|id))? ?(?:/|-|&|and) ?(?:product )?(?:description|desc)|(?:item |product |service |charge |charges |work |job |part |material |goods )?(?:description|descriptions|desc|descrip|details?|particulars)(?: of (?:goods|services?|work|charges?|items?|product|merchandise|work performed|services? rendered|services? performed))?|(?:product|service|services|activity|items?|goods|particulars|charge|charge type|materials?|products?)(?: ?[/&] ?(?:service|services|description|product|products|details))?|services? (?:performed|rendered|provided)|work performed|item ?(?:[/&]|and) ?description|product description|description ?[/&] ?(?:notes|details|services?|part|item)|task|professional services|title|equipment|equipment description|item name|name of item|product and description|category|type of service|merchandise|summary'],
  ['unit', 'u/?m|uom|um|unit|unit of measure|unit meas|per|pkg|pack|pack size|pack/size|size|u of m|unit/pkg|units of measure|measure|sell unit|price unit|price per unit|pricing uom|price um|price uom|uom price|u m|qty um|qty uom|sell uom'],
  ['line', 'line|ln|lin|line ?(?:#|no|number|item)|#|no|item ?(?:no)?|seq|pos|row|sl|sl no|s/n'],
  ['discount', '(?:disc|discount|dis)(?: ?(?:%|pct|percent|amt|amount))?|less|% ?(?:disc|discount|off)'],
  ['tax', '(?:sales )?tax(?:ed|able)?(?: ?(?:%|rate|code|amt|amount|y/n|flag|status|type))?|tx|tax\\?|txbl|taxable\\?|t|st|vat|taxes'],
  ['date', 'date|service date|date of service|dos|dates?|ship date|date shipped|work date|delivery date|del date|week ending|w/e|date performed|trans date|period|service period|date delivered|date worked|day'],
  ['other', 'lot|lot ?(?:#|no|number)|serial|serial ?(?:#|no|number)|exp|exp date|expiration|expires|origin|brand|color|weight|wt|gross wt|gross|tare|catch wt|ticket ?(?:#|no|number)?|truck ?(?:#|no|number)?|location|employee|employee name|name|staff|consultant|attorney|atty|timekeeper|tkpr|initials|init|class|customer|whse|wh|bin|status|notes?|remarks|po ?(?:#|no|number)?|ref|ref ?(?:#|no|number)|reference|job|job ?(?:#|no|number)?|project|route|vin|from|to|bol ?(?:#|no|number)?|gl|acct|department|dept|core|state|county|plant|mix|slump|load|meter|previous|prior|present|current|readings?|multiplier|commodity|hm|class code|nmfc|worker|position|candidate|shift|ot hours|ot rate|st hours|tech|freq|frequency|manufacturer|mfg|pro ?(?:#|no|number)?|bol|invoice ?(?:#|no|number)?|wk|comments?|drop|term|start|end|qty per|per case|ea/cs|lbs?|price basis|deposit|temp'],
];
const COMPILED = KINDS.map(([kind, source]) => ({ kind, pattern: new RegExp(`^(?:${source})$`) }));

/** "Line amount excl tax" and "Price usd" mean the same without their ending. */
const plainHead = (phrase: string) => phrase.replace(/ (?:(?:excl|excluding|incl|including|before|ex|w\/o) (?:sales )?tax|usd|us|us\$)$/, '').trim() || phrase;

function kindOf(phrase: string): ColumnKind | null {
  const plain = plainHead(phrase);
  for (const { kind, pattern } of COMPILED) if (pattern.test(plain)) return kind;
  return null;
}

interface Part {
  tokens: Token[];
  x: number;
  right: number;
}

const partOf = (tokens: Token[]): Part => ({ tokens, x: Math.min(...tokens.map((t) => t.x)), right: Math.max(...tokens.map((t) => t.right)) });

/** Cuts a head row where the words stand apart. */
function partsOf(row: Row): Part[] {
  const parts: Token[][] = [];
  for (const token of row.tokens) {
    const before = parts.at(-1)?.at(-1);
    // A slash holds its neighbors together: "Item number / Description".
    const reach = [token.text, before?.text].some((text) => text === '/' || text === '&') ? 1.2 : 0.85;
    if (before && token.x - before.right < reach * Math.min(token.size, before.size)) parts.at(-1)!.push(token);
    else parts.push([token]);
  }
  return parts.map(partOf);
}

/** Reads one part as one column, or as several that stand close together. */
function columnsOfPart(part: Part, recognized: boolean): Column[] | null {
  const phrase = phraseOf(part.tokens, recognized, headWord);
  const kind = kindOf(phrase);
  const column = (kind: ColumnKind, phrase: string, tokens: Token[]): Column => {
    const { x, right } = partOf(tokens);
    return { kind, phrase, x, right, from: x, to: right };
  };
  if (kind) return [column(kind, phrase, part.tokens)];
  const tokens = [...part.tokens].sort((a, b) => a.x - b.x);
  const columns: Column[] = [];
  for (let from = 0; from < tokens.length; ) {
    let to = Math.min(tokens.length, from + 4);
    let found: ColumnKind | null = null;
    for (; to > from; to--) {
      found = kindOf(phraseOf(tokens.slice(from, to), recognized, headWord));
      if (found) break;
    }
    if (!found) return null;
    columns.push(column(found, phraseOf(tokens.slice(from, to), recognized, headWord), tokens.slice(from, to)));
    from = to;
  }
  // "Employee / Position" that lost its slash is still one column.
  return columns.every((c) => c.kind === 'other') ? [column('other', phrase, part.tokens)] : columns;
}

/** Joins words of two or three rows that stand over each other, such as "Unit" above "Price". */
function stack(rows: Row[]): Part[] {
  const parts: Part[] = [];
  for (const row of rows) {
    for (const part of partsOf(row)) {
      const over = parts.filter((p) => Math.min(p.right, part.right) - Math.max(p.x, part.x) > 0.25 * Math.min(p.right - p.x, part.right - part.x));
      if (over.length === 1) Object.assign(over[0]!, partOf([...over[0]!.tokens, ...part.tokens]));
      else parts.push(part);
    }
  }
  return parts.sort((a, b) => a.x - b.x);
}

/** Heads of the boxes with the invoice number, the dates and the terms, which are no list of goods. */
const ABOUT = /^(?:(?:invoice|bill|document|customer|cust|account|acct|client) (?:number|no|#|date|id|code)|(?:due|order|ship|shipped|invoice|statement) date|date (?:due|ordered|shipped)|terms|payment terms|ship via|shipped via|due|(?:customer |cust |your )?(?:p ?o|purchase order|order) (?:number|no|#)|purchase order|sales ?person|sales rep|sales order.*|page|amount due|balance due|total due|payments?)$/;

function isAboutInvoice(columns: Column[]): boolean {
  const about = columns.filter((c) => ABOUT.test(c.phrase)).length;
  const sums = columns.filter((c) => /^(?:sub ?total|merchandise|freight|shipping|handling|(?:sales )?tax|misc.*|deposit|(?:invoice )?total(?: due)?)$/.test(c.phrase)).length;
  const names = columns.some((c) => c.kind === 'description' || c.kind === 'item');
  const numbers = columns.filter((c) => c.kind === 'quantity' || c.kind === 'price' || c.kind === 'amount').length;
  return about > 3 || (about > 1 && numbers < 3) || (!names && (about > 0 || sums > 1)) || sums > 2;
}

/** Tries to read one to three rows as the head of a list of goods. */
export function headAt(rows: Row[], start: number, recognized: boolean): TableHead | null {
  const first = rows[start]!;
  let best: { head: TableHead; worth: number } | null = null;
  for (let count = 1; count <= 3; count++) {
    const group = rows.slice(start, start + count);
    const last = group.at(-1)!;
    if (group.length < count || last.page !== first.page) break;
    if (count > 1 && last.base - group.at(-2)!.base > 1.75 * Math.max(last.size, first.size)) break;
    if (last.tokens.some((t) => (parseAmount(t.text)?.decimals ?? 0) > 0)) break;
    // Heads are words. A number means that this is a filled-in box or already the first line.
    if (group.some((row) => row.tokens.some((t) => /\d{2}/.test(t.text)))) break;
    const parts = stack(group);
    const columns: Column[] = [];
    let words = 0;
    let known = 0;
    let odd = 0;
    for (const part of parts) {
      const read = columnsOfPart(part, recognized);
      words += part.tokens.length;
      if (read) {
        known += part.tokens.length;
        columns.push(...read);
      } else {
        // An unusual word still marks a column; what is in it has to tell its meaning.
        odd++;
        columns.push({ kind: 'other', phrase: phraseOf(part.tokens, recognized, headWord), x: part.x, right: part.right, from: part.x, to: part.right });
      }
    }
    // In a scan more words can be misread; then the row below has to look like a first line.
    const below = rows[start + count];
    const followed = recognized && !!below && below.page === first.page && amountsIn(below).length > 0;
    if (columns.length - odd < 2 || odd > columns.length * (followed ? 0.7 : 0.45) || (!followed && known < words * 0.7 && columns.length - odd < 3 && odd > 1)) continue;
    if (isAboutInvoice(columns)) continue;
    const kinds = new Set(columns.map((c) => c.kind));
    const numbers = ['amount', 'price', 'quantity'].filter((k) => kinds.has(k as ColumnKind)).length;
    const names = ['description', 'item'].filter((k) => kinds.has(k as ColumnKind)).length;
    if (!kinds.has('amount') && !kinds.has('price')) continue;
    if (!names && numbers < 2) continue;
    // Each word must be explained; a second row that explains nothing new is the first item.
    const worth = numbers * 2 + names * 2 + columns.length * 0.1 - (words - known) - (count - 1) * 0.3;
    if (!best || worth > best.worth) best = { head: { rows: group, columns: settle(columns) }, worth };
  }
  return best?.head ?? null;
}

/** Each of the main kinds may occur once; what is left over keeps its place but not its meaning. */
function settle(columns: Column[]): Column[] {
  const sorted = [...columns].sort((a, b) => a.x - b.x);
  const only = (kind: ColumnKind, prefer: (c: Column) => number) => {
    const same = sorted.filter((c) => c.kind === kind);
    if (same.length < 2) return;
    const best = same.reduce((a, b) => (prefer(b) > prefer(a) ? b : a));
    for (const column of same) if (column !== best) column.kind = kind === 'quantity' ? 'ordered' : 'other';
  };
  const sums = sorted.filter((c) => c.kind === 'amount');
  only('amount', (c) => (/total|amount|ext/.test(c.phrase) ? 1000 : 0) + c.x);
  // "Net price" beside "Ext. amount" is the price of one.
  for (const column of sums) if (column.kind === 'other' && /price|cost/.test(column.phrase) && !sorted.some((c) => c.kind === 'price')) column.kind = 'price';
  only('price', (c) => (/list|base/.test(c.phrase) ? 0 : 1000) + c.x);
  only('quantity', (c) => (/ship|inv|bill|deliv/.test(c.phrase) ? 2000 : /qty|quantity|hours|hrs/.test(c.phrase) ? 1000 : 0) + c.x);
  const names = sorted.filter((c) => c.kind === 'description');
  only('description', (c) => (/desc/.test(c.phrase) ? 2000 : /detail|particular|performed|rendered/.test(c.phrase) ? 1000 : 0) + (c.right - c.x));
  // "Product" beside "Details" is the item number.
  for (const column of names) if (column.kind === 'other' && /^(?:items?|products?|part|material|activity|services?)$/.test(column.phrase)) column.kind = 'item';
  only('item', (c) => (/part|item|sku|product/.test(c.phrase) ? 1000 : 0) - c.x);
  const has = (kind: ColumnKind) => sorted.find((c) => c.kind === kind);
  if (!has('quantity')) {
    const ordered = sorted.filter((c) => c.kind === 'ordered' && !/back|b\/o|bo|open/.test(c.phrase));
    if (ordered[0]) ordered[0].kind = 'quantity';
  }
  if (!has('description')) {
    const named = sorted.find((c) => c.kind === 'item' && /^(?:item|part|product|material)$/.test(c.phrase));
    if (named) named.kind = 'description';
  }
  return sorted;
}

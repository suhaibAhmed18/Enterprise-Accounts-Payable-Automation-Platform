import { overlap, type Cell, type Row } from '../layout/rows.js';
import type { FieldName } from '../types.js';
import { phraseOf, plainWord } from './words.js';

/** What a label announces: a field, or something that must not be mistaken for one. */
export type Kind =
  | Extract<FieldName, 'number' | 'date' | 'dueDate' | 'orderNumber' | 'supplierTaxId' | 'routingNumber'>
  | 'account'
  | 'bankAccount'
  | 'title'
  | 'creditTitle'
  | 'billTo'
  | 'shipTo'
  | 'remitTo'
  | 'from'
  | 'phone'
  | 'fax'
  | 'email'
  | 'other';

export interface Label {
  kind: Kind;
  /** How surely this wording means this field. */
  strength: number;
  /** The wording itself, in lower case and without punctuation. */
  phrase: string;
  cell: Cell;
  /** Its words in the cell, the last one not included. */
  from: number;
  to: number;
  /** False in running text, where a value can only follow directly. */
  leads: boolean;
  colon: boolean;
  x: number;
  right: number;
}

const N = '(?: ?(?:number|numbers|num|nbr|nr|no|#|id|code))';

const PATTERNS: [Kind, number, string][] = [
  // Numbers that look like invoice numbers and are not.
  ['other', 1, `(?:original|applies to|applied to|apply to|credited|related|reference|against|for) (?:invoice|inv)(?:${N}| date)?`],
  ['other', 1, `(?:customer|cust|client|patient|member|vendor|supplier|dealer|store|branch|location|department|dept|route|job|project|matter|client matter|work order|wo|ticket|service ticket|delivery|delivery ticket|load|packing slip|packing list|picking|shipment|tracking|bol|bill of lading|b/l|pro|contract|quote|quotation|estimate|proposal|sales order|so|salesorder|our order|release|requisition|req|case|claim|serial|model|lot|batch|license|permit|meter|unit|truck|trailer|driver|agreement|rental agreement|reservation|registration|policy|exemption|resale|certificate|cert|control|confirmation|transaction|check|cheque|duns|cage|npi|dea|form|plan|subscription|seal|container|appointment|cycle|group|order ref|shipper|web order|internet order|registration|asn|edi|gl|s/o|slip)${N}`],
  ['other', 1, `(?:customer|client|our|order|ship|shipping|shipped|ship via|shipped via|via|carrier|ordered|sales|store|job|project|matter|work order|ticket|quote|estimate|contract|service|pickup|pick up|delivery|delivered|received|print|printed|post|posting|period|start|end|from|through|thru|cut off|cutoff|closing|last payment|payment|paid|discount|po|purchase order|effective|expiration|exp|expires|entered|requested|promised|completion|completed|call|read|next read|reading|cancel|week ending|week|check) date`],
  ['other', 1, 'date (?:ordered|shipped|delivered|received|printed|paid|required|entered|completed|of service|of order|of delivery|of shipment|of supply|requested)'],
  ['other', 1, `(?:payment )?terms|payment method|payment type|ship via|shipped via|via|carrier|fob|f o b|salesperson|sales person|sales rep|salesman|slsmn|slsm|rep|representative|account manager|ordered by|order by|entered by|taken by|clerk|buyer|requested by|technician|tech|prepared by|approved by|contact|attention|attn|job|job name|project|project name|matter|re|regarding|subject|period|billing period|service period|service dates?|dates? of service|page|pages|pg|page${N}|time|weight|pieces|pallets|cartons|class|department|dept|driver|truck|trailer|route|zone|warehouse|whse|branch|notes?|comments?|memo|remarks|special instructions|instructions|freight terms|incoterms|customer reference|customer ref|your reference|your ref|your ref${N}|reference|ref|reference${N}|ref${N}|our reference|our ref|website|web|url|hours|office hours|po box|p o box|box|previous invoice|late fee|finance charge|swift|swift code|bic|iban|check|lockbox|attn${N}|dept${N}|pin|security code|access code|auth${N}|invoices|work order|wo|ticket|sales order|tracking|bol|quote|quotation|estimate|contract|packing slip|delivery ticket|serial|model|make|year|vin|license|lic${N}?|duns|meter|usage|multiplier|tax exempt${N}?|exempt${N}?|resale${N}?|tax exemption${N}?|sales tax license${N}?|sales tax permit${N}?|state tax id|state id`],

  ['number', 0.98, `(?:tax |sales |freight |our |this |commercial |service |progress |rental )?(?:invoice|inv|bill|freight bill|credit memo|credit note|credit|debit memo|cr memo|memo|billing|credit invoice|invoice ?/ ?bill|invoice (?:&|and|/) (?:ref|reference|order))(?: ref| reference| doc| document)?${N}|(?:invoice|inv|bill) (?:ref|reference)`],
  ['number', 0.85, `(?:document|doc|receipt|statement)${N}`],
  ['number', 0.6, 'number|num|nbr|no|#'],
  ['title', 0.7, '(?:tax |sales |freight |commercial |service |original |final |progress |rental |customer |proforma )?invoice|inv|bill|billing invoice|invoice/bill'],
  ['creditTitle', 0.7, 'credit memo|credit note|credit memorandum|credit invoice|cr memo|credit'],

  ['date', 0.98, '(?:invoice|inv|bill|billing|issue|issued|document|doc|credit|credit memo|credit note|memo|tax)(?: issue)? (?:date|dated|dt)|date of (?:issue|invoice|bill)|date (?:issued|invoiced|billed)|(?:invoice )?(?:issued|dated)(?: on)?|invoice issued|invoiced(?: on)?|billed on'],
  ['date', 0.88, 'date'],
  ['date', 0.82, 'statement date'],
  ['dueDate', 0.98, '(?:payment |pmt |net |invoice |bill |balance |total |amount )?due (?:date|by|on|on or before|before)|date due|payment due(?: date| by| on| upon)?|(?:please )?(?:pay|payable|remit) (?:by|before|on or before)|payment is due(?: by| on)?|(?:payment|payable|invoice|balance) (?:is )?due (?:by|on|no later than)|pay this amount by|due and payable by|(?:payment |pmt |invoice )?due no later than|pmt due|invoice due'],
  ['dueDate', 0.92, 'due|net due|is due'],

  ['orderNumber', 0.98, `(?:customer |cust |your |client |buyer |buyers |customers |blanket )?(?:purchase order|po|p o|purch order|purchase ord|purch ord|p/o)(?: ref| reference|/ref)?${N}?(?: ?/ ?(?:release|rel|ref|job|contract)${N}?)?`],
  ['other', 1, 'return authorization|rma|ra|original invoice date'],
  ['orderNumber', 0.9, `(?:customer|cust|your|client|buyers?|customers) (?:order|ord)(?: ref)?${N}?`],
  ['orderNumber', 0.55, `(?:order|ord)${N}`],

  ['supplierTaxId', 0.97, `(?:our )?(?:federal|fed|us|irs)?(?: ?(?:tax|employer|taxpayer|tax payer))?(?: ?(?:id|i d|identification|ident))(?: ?(?:number|no|#|num))*`],
  ['supplierTaxId', 0.97, `(?:irs|federal ein|fed ein|fein|ein|tin|fed id|federal id|tax id|taxpayer id)(?:/(?:fein|ein|tin|ssn))?${N}?|f e i n|e i n`],

  ['routingNumber', 0.97, `(?:ach |wire |bank |domestic |aba |ach/wire |wire/ach )?(?:routing|aba|rtn|aba/routing|routing/aba|aba routing|routing transit|transit routing|routing and transit|transit|aba/rtn|rt|rtng|ach aba|wire aba)(?: ?(?:number|no|#|num|code))*(?: ?(?:aba|ach|wire))?`],
  ['bankAccount', 0.97, `(?:bank|checking|check|deposit|ach|wire|beneficiary|savings|dda|credit to|receiving|our bank)(?: ?(?:account|acct|a/c))${N}?|dda${N}?`],
  ['account', 0.6, `(?:account|acct|a/c|acc)${N}?`],

  ['billTo', 0.97, `(?:bill|billed|billing|invoice|invoiced|sold|sell|charge|charged|credit|credited)(?: to)(?: address| party)?${N}?|bill to/sold to|sold to/bill to|billing (?:address|information)|(?:customer|client|buyer) (?:name|address|name and address|information|info|details)|invoice for|prepared for|service for|bill to customer|to`],
  ['billTo', 0.85, 'customer|client|purchaser|billed|bill to|sold to|for'],
  ['shipTo', 0.97, `(?:ship|shipped|shipping|deliver|delivered|delivery|consigned|dispatch)(?: to)(?: address| party)?${N}?|(?:shipping|delivery|service|job|site|project|work|property|installation|job site|jobsite) (?:address|location|site)|consignee|jobsite|job site|ship from|shipped from|shipper|origin|destination|service at|work performed at|premises|end user|location`],
  ['remitTo', 0.97, '(?:please )?(?:remit|send|mail|make)(?: all| your)?(?: payments?| checks?| checks? payable| remittance)? to|remit(?:tance)? (?:address|to address)|(?:please )?make (?:all )?checks? payable to|checks? payable to|payable to|pay to|payment address|remittance|payee|beneficiary|beneficiary name|account name|name on account|send payments? to|mail (?:payments?|checks?) to|pay to the order of'],
  ['from', 0.9, 'from|vendor|supplier|seller|sold by|billed by|issued by|invoice from|bill from|service provider|provider'],

  ['fax', 1, 'fax|fx|facsimile|f|fax #|fax no|fax number|telefax'],
  ['phone', 1, 'phone|telephone|tel|ph|t|p|o|office|main|toll free|call|phone #|phone no|phone number|tel #|tel no|mobile|cell|direct|customer (?:service|care|support|inquiries|relations)|phone/fax|questions|billing questions|billing inquiries|inquiries'],
  ['email', 1, 'email|e mail|mail|e|email address'],
];

const COMPILED = PATTERNS.map(([kind, strength, source]) => ({ kind, strength, pattern: new RegExp(`^(?:${source})$`) }));
// A phrase can only be a label if each of its words occurs somewhere in the patterns.
const VOCABULARY = new Set(PATTERNS.flatMap(([, , source]) => source.match(/[a-z]+|#|&/g) ?? []));
const isLabelWord = (word: string) => word.split(/[ /]+/).every((part) => !part || VOCABULARY.has(part));

const MOST_WORDS = 6;

function kindOf(phrase: string): { kind: Kind; strength: number } | null {
  let best: { kind: Kind; strength: number } | null = null;
  for (const { kind, strength, pattern } of COMPILED) {
    if (pattern.test(phrase) && (!best || strength > best.strength)) best = { kind, strength };
  }
  return best;
}

/** A label printed over two rows, such as "Customer" above "P.O. No." in the head of a grid. */
export function stackedLabels(upper: Row, lower: Row, recognized: boolean): Label[] {
  if (upper.page !== lower.page || lower.base - upper.base > 1.7 * lower.size) return [];
  const labels: Label[] = [];
  const isLabel = (cell: Cell) => cell.tokens.length <= 3 && /[a-z]{2}/i.test(cell.text) && cell.tokens.every((t) => isLabelWord(plainWord(t.text, recognized)));
  for (const cell of lower.cells) {
    const above = upper.cells.filter((other) => overlap(cell, other) > 0.3);
    if (above.length !== 1 || !isLabel(cell) || !isLabel(above[0]!)) continue;
    const phrase = phraseOf([...above[0]!.tokens, ...cell.tokens], recognized);
    const match = kindOf(phrase);
    if (match) labels.push({ ...match, phrase, cell, from: 0, to: cell.tokens.length, leads: true, colon: false, x: Math.min(cell.x, above[0]!.x), right: Math.max(cell.right, above[0]!.right) });
  }
  return labels;
}

/** All labels of a row, from left to right and without overlaps. */
export function labelsIn(row: Row, recognized: boolean): Label[] {
  const labels: Label[] = [];
  for (const cell of row.cells) {
    const words = cell.tokens.map((token) => plainWord(token.text, recognized));
    let free = true;
    for (let from = 0; from < words.length; ) {
      let found: { kind: Kind; strength: number; to: number; phrase: string } | null = null;
      let phrase = '';
      for (let to = from + 1; to <= Math.min(words.length, from + MOST_WORDS); to++) {
        const word = words[to - 1]!;
        if (!isLabelWord(word)) break;
        phrase = `${phrase} ${word}`.trim();
        const match = phrase && kindOf(phrase);
        if (match) found = { ...match, to, phrase };
        // A colon ends a label for good.
        if (/[:]$/.test(cell.tokens[to - 1]!.text)) break;
      }
      const first = cell.tokens[from]!;
      const before = labels.at(-1);
      // "Invoice no: INV 2026 0012": here INV begins the value.
      if (found && before?.cell === cell && before.to === from && ['number', 'title', 'orderNumber'].includes(before.kind) && /^[A-Z]{2,4}$/.test(first.text) && /\d/.test(cell.tokens[from + 1]?.text ?? '')) found = null;
      if (!found) {
        free = /[\d:|]/.test(first.text) || /^[|,;·•-]$/.test(first.text);
        from++;
        continue;
      }
      const last = cell.tokens[found.to - 1]!;
      const colon = /[:]$/.test(last.text) || cell.tokens[found.to]?.text === ':';
      const short = found.phrase.length <= 3 && /^(?:[a-z]|to|for|fx|ph|re|via)$/.test(found.phrase);
      // A letter or a small word is a label only in front of a colon: "F: 216-555-0142".
      if (!short || colon || /^[A-Z][.:]$/.test(last.text)) {
        labels.push({
          kind: found.kind,
          strength: found.strength,
          phrase: found.phrase,
          cell,
          from,
          to: cell.tokens[found.to]?.text === ':' ? found.to + 1 : found.to,
          leads: from === 0 || free,
          colon,
          x: first.x,
          right: last.right,
        });
      }
      free = colon;
      from = found.to;
    }
  }
  return labels;
}

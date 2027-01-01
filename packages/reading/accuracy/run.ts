/**
 * Measures how well invoices are read. Run it with `pnpm accuracy`, or with options:
 *   --set heldout|reviewed|tuned  which layouts (heldout unless given)
 *   --kind text|scan|all  PDFs with text, scans of them, or both
 *   --seeds 3             how many invoices of each layout as text
 *   --scans 2             how many scans of each layout
 * Nobody who worked on the reader looked at the held-out layouts, so only sums are printed for them. The
 * reviewed layouts were a held-out set once; they were opened to find out what was missing.
 */
import { parseArgs } from 'node:util';
import { learn, readInvoice } from '../src/index.js';
import type { FieldName, FileType, Reading } from '../src/types.js';
import { heldout } from './heldout/index.js';
import { reviewed } from './reviewed/index.js';
import type { Truth } from './kit/invoice.js';
import type { Layout } from './kit/layout.js';
import { jpeg, picturePdf, png, scan, type ScanStyle } from './kit/scan.js';
import { isSure, judge, judgeLines, type Verdict } from './kit/score.js';
import { styleNames, styles, type StyleName } from './kit/styles.js';
import { tiff } from './kit/tiff-writer.js';
import { tuned } from './tuned/index.js';

const { values } = parseArgs({
  options: {
    set: { type: 'string', default: 'heldout' },
    kind: { type: 'string', default: 'all' },
    seeds: { type: 'string', default: '4' },
    scans: { type: 'string', default: '3' },
  },
});

const FIELDS: FieldName[] = ['number', 'date', 'total', 'supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'billTo', 'dueDate', 'orderNumber', 'currency', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber'];

interface Row {
  right: number;
  sure: number;
  wrong: number;
  unsure: number;
}

class Table {
  private readonly rows = new Map<string, Row>();
  documents = 0;
  pages = 0;
  ms = 0;
  failures: string[] = [];

  private add(name: string, verdict: Verdict, sure: boolean): void {
    const row = this.rows.get(name) ?? { right: 0, sure: 0, wrong: 0, unsure: 0 };
    row[verdict]++;
    if (verdict === 'right' && sure) row.sure++;
    this.rows.set(name, row);
  }

  score(reading: Reading, truth: Truth): void {
    this.documents++;
    this.pages += reading.pages;
    for (const name of FIELDS) {
      const verdict = judge(name, reading, truth);
      if (verdict) this.add(name, verdict, isSure(name, reading));
    }
    for (const verdict of judgeLines(reading.lines, truth.lines).verdicts) this.add('lines', verdict, true);
  }

  print(title: string): void {
    const percent = (part: number, all: number) => `${((100 * part) / Math.max(1, all)).toFixed(1)}%`.padStart(8);
    console.log(`\n${title}: ${this.documents} invoices, ${this.pages} pages, ${(this.ms / Math.max(1, this.pages) / 1000).toFixed(1)} s per page`);
    console.log(`${'field'.padEnd(16)}${'printed'.padStart(8)}${'correct'.padStart(9)}${'of them sure'.padStart(14)}${'wrong, sure'.padStart(13)}${'uncertain'.padStart(11)}`);
    const all: Row = { right: 0, sure: 0, wrong: 0, unsure: 0 };
    const line = (name: string, row: Row) => {
      const count = row.right + row.wrong + row.unsure;
      console.log(`${name.padEnd(16)}${String(count).padStart(8)} ${percent(row.right, count)}${percent(row.sure, count).padStart(14)}${percent(row.wrong, count).padStart(13)}${percent(row.unsure, count).padStart(11)}`);
    };
    for (const name of FIELDS) {
      const row = this.rows.get(name);
      if (!row) continue;
      line(name, row);
      for (const key of ['right', 'sure', 'wrong', 'unsure'] as const) all[key] += row[key];
    }
    line('all fields', all);
    const lines = this.rows.get('lines');
    if (lines) line('lines of goods', lines);
    if (this.failures.length) console.log(`Not read at all: ${this.failures.length} (${[...new Set(this.failures)].join('; ')})`);
  }
}

interface Job {
  table: Table;
  layout: Layout;
  seed: number;
  style?: StyleName;
}

/** Scans reach the reader in all the forms people send them. */
async function asSent(pdf: Uint8Array, style: ScanStyle, seed: number, form: number): Promise<{ file: Uint8Array; type: FileType }> {
  const pages = await scan(pdf, style, seed);
  const one = pages.length === 1;
  if (style.hard) return { file: tiff(pages, style.dpi, 'fax'), type: 'image/tiff' };
  if (one && form % 4 === 1) return { file: png(pages[0]!), type: 'image/png' };
  if (one && form % 4 === 2) return { file: jpeg(pages[0]!, style.jpeg), type: 'image/jpeg' };
  if (form % 4 === 3) return { file: tiff(pages, style.dpi), type: 'image/tiff' };
  return { file: await picturePdf(pages, style.dpi, style.jpeg), type: 'application/pdf' };
}

const sets = { tuned, reviewed, heldout };
const layouts = sets[values.set as keyof typeof sets] ?? heldout;
const text = new Table();
const low = new Table();
const high = new Table();
const jobs: Job[] = [];
if (values.kind !== 'scan') for (let seed = 101; seed <= 100 + Number(values.seeds); seed++) for (const layout of layouts) jobs.push({ table: text, layout, seed });
if (values.kind !== 'text') {
  layouts.forEach((layout, i) => {
    for (let n = 0; n < Number(values.scans); n++) {
      const style = styleNames[(i * 3 + n * 2 + n) % styleNames.length]!;
      jobs.push({ table: styles[style].dpi >= 300 ? high : low, layout, seed: 201 + n, style });
    }
  });
}

let done = 0;
async function work(): Promise<void> {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { table, layout, seed, style } = job;
    const sample = await layout.make(seed);
    const sent = style ? await asSent(sample.pdf, styles[style], seed, done) : { file: sample.pdf, type: 'application/pdf' as const };
    const start = performance.now();
    try {
      table.score(await readInvoice(sent.file, sent.type, { ourNames: sample.truth.ourNames }), sample.truth);
    } catch (error) {
      table.failures.push((error as Error).message);
      table.score({ engine: 'text', pages: 1, fields: {}, lines: [], words: [], problems: [] }, sample.truth);
    }
    table.ms += performance.now() - start;
    if (++done % 25 === 0) console.error(`${done} done, ${jobs.length} to go`);
  }
}
// Two at a time: recognition needs a few hundred megabytes for each page it works on.
await Promise.all([work(), work()]);

/**
 * What one corrected invoice is worth: a person puts right what came out wrong on the first invoice of a
 * layout, and the next one is read without and with that memory. The makers of these invoices differ from
 * one to the next, so nothing about the supplier itself is taught.
 */
async function measureLearning(): Promise<void> {
  const facts = ['supplierName', 'supplierTaxId', 'supplierEmail', 'supplierPhone', 'currency'];
  const count = { layouts: 0, before: 0, after: 0, wrongAfter: 0, all: 0 };
  for (const layout of layouts) {
    const [first, next] = [await layout.make(301), await layout.make(302)];
    const reading = await readInvoice(first.pdf, 'application/pdf', { ourNames: first.truth.ourNames });
    const names = FIELDS.filter((name) => !facts.includes(name));
    const corrected = Object.fromEntries(names.filter((name) => (judge(name, reading, first.truth) ?? 'right') !== 'right').map((name) => [name, first.truth.fields[name] ?? '']));
    if (!Object.keys(corrected).length) continue;
    count.layouts++;
    const hints = learn(reading, corrected);
    const without = await readInvoice(next.pdf, 'application/pdf', { ourNames: next.truth.ourNames });
    const taught = await readInvoice(next.pdf, 'application/pdf', { ourNames: next.truth.ourNames, hints });
    for (const name of names) {
      const verdict = judge(name, taught, next.truth);
      if (judge(name, without, next.truth) === 'right') count.before++;
      if (verdict === 'right') count.after++;
      if (verdict === 'wrong') count.wrongAfter++;
      if (next.truth.fields[name] !== undefined) count.all++;
    }
  }
  console.log(`\nLearning: ${count.layouts} of ${layouts.length} layouts had something to correct. On their next invoice ${count.before} of ${count.all} fields were right before and ${count.after} after one correction, ${count.wrongAfter} wrong but sure.`);
}

const name = layouts === tuned ? 'Tuned layouts' : layouts === reviewed ? 'Reviewed layouts' : 'Held-out layouts';
if (text.documents) text.print(`${name}, PDFs with text`);
if (low.documents) low.print(`${name}, scans at 200 dpi`);
if (high.documents) high.print(`${name}, scans at 300 dpi`);
if (values.kind !== 'scan') await measureLearning();

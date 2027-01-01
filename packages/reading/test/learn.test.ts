import { describe, expect, it } from 'vitest';
import { learn, readInvoice, type FieldName, type LayoutHints, type Reading } from '@apex/reading';
import type { Sample } from '../accuracy/kit/layout.js';
import { jpeg, scan } from '../accuracy/kit/scan.js';
import { judge } from '../accuracy/kit/score.js';
import { PDF, sample } from './helpers.js';

const read = ({ pdf, truth }: Sample, hints?: LayoutHints) => readInvoice(pdf, PDF, { ourNames: truth.ourNames, ...(hints ? { hints } : {}) });
const wrongIn = (reading: Reading, { truth }: Sample) => (Object.keys({ ...truth.fields, ...reading.fields }) as FieldName[]).filter((name) => ![null, 'right'].includes(judge(name, reading, truth)));

/** What a person would type into the fields that came out wrong or empty. */
const correct = (reading: Reading, sent: Sample) => Object.fromEntries(wrongIn(reading, sent).map((name) => [name, sent.truth.fields[name] ?? '']));

describe('learning from corrections', () => {
  it.each(['own-words', 'misleading-words', 'bare-numbers'])('reads the next invoices of a supplier after one correction: %s', async (id) => {
    const first = await sample(id, 1);
    const reading = await read(first);
    expect(wrongIn(reading, first).length).toBeGreaterThanOrEqual(3);
    // It has to survive a database.
    const hints = JSON.parse(JSON.stringify(learn(reading, correct(reading, first)))) as LayoutHints;
    for (const seed of [2, 3]) {
      const next = await sample(id, seed);
      expect(wrongIn(await read(next), next).length).toBeGreaterThanOrEqual(3);
      const better = await read(next, hints);
      expect(wrongIn(better, next)).toEqual([]);
      for (const name of ['number', 'total'] as const) expect(better.fields[name]!.confidence).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('helps with a scan after learning from a PDF', async () => {
    const first = await sample('misleading-words', 1);
    const reading = await read(first);
    const hints = learn(reading, correct(reading, first));
    const next = await sample('misleading-words', 4);
    const [page] = await scan(next.pdf, { dpi: 200, tilt: 0.8, noise: 6 });
    const { fields } = await readInvoice(jpeg(page!, 80), 'image/jpeg', { hints, ourNames: next.truth.ourNames });
    expect(fields).toMatchObject({ number: { value: next.truth.fields.number }, date: { value: next.truth.fields.date }, total: { value: next.truth.fields.total } });
  });

  it('learns from a scan that lies on its side', async () => {
    const first = await sample('misleading-words', 1);
    const [page] = await scan(first.pdf, { dpi: 200, turned: 90, noise: 4 });
    const reading = await readInvoice(jpeg(page!, 85), 'image/jpeg', { ourNames: first.truth.ourNames });
    const hints = learn(reading, { number: first.truth.fields.number! });
    const next = await sample('misleading-words', 3);
    expect((await read(next, hints)).fields.number).toMatchObject({ value: next.truth.fields.number });
  });

  it('does nothing on the pages of another supplier', async () => {
    const first = await sample('misleading-words', 1);
    const reading = await read(first);
    const hints = learn(reading, correct(reading, first));
    const other = await sample('split-tax', 3);
    expect(await read(other, hints)).toEqual(await read(other));
  });

  it('remembers that a field does not exist', async () => {
    const first = await sample('misleading-words', 1);
    const hints = learn(await read(first), { number: '' });
    const next = await sample('misleading-words', 2);
    expect((await read(next, hints)).fields.number!.confidence).toBeLessThan(0.8);
  });

  it('never stores bank details, only their place', async () => {
    const first = await sample('wire-and-remit', 1);
    const hints = learn(await read(first), { accountNumber: '999888777', routingNumber: '021000021' });
    expect(JSON.stringify(hints)).not.toMatch(/999888777|021000021/);
  });

  it('counts what is confirmed again and does not change what it was given', async () => {
    const first = await sample('misleading-words', 1);
    const reading = await read(first);
    const once = learn(reading, { number: first.truth.fields.number! });
    const copy = structuredClone(once);
    const twice = learn(reading, { number: first.truth.fields.number! }, once);
    expect(once).toEqual(copy);
    expect(twice.fields.number![0]!.seen).toBe(2);
  });
});

import { expect, it } from 'vitest';
import { headAt } from '../src/fields/columns.js';
import { contextOf } from '../src/fields/context.js';
import { roleOf } from '../src/fields/roles.js';
import { parseAmount } from '../src/values/amount.js';
import { isAddressLine, isName } from '../src/fields/names.js';
import type { Token } from '../src/layout/tokens.js';
import { Random } from '../accuracy/kit/random.js';

const WORDS = 'ab to on no id tax total less sub amount due the and of net invoice sales freight shipping handling discount state county city local qty unit price item number description per & / # % 12 8.25 $ 1,234.50 charge fee payment received paid by for incl excl before after 12/31/2026 st ave'.split(' ');

/** A sender can write anything on a page. No wording may keep the patterns busy for long. */
it('looks through any row of words quickly', () => {
  const random = new Random(3);
  let slowest = { ms: 0, text: '' };
  const measure = (text: string, work: () => unknown) => {
    const start = performance.now();
    work();
    const ms = performance.now() - start;
    if (ms > slowest.ms) slowest = { ms, text };
  };
  const phrases = [...WORDS.map((word) => `${word} `.repeat(24).trim()), ...Array.from({ length: 4000 }, () => Array.from({ length: random.int(3, 30) }, () => random.pick(WORDS)).join(' '))];
  for (const phrase of phrases) {
    measure(phrase, () => [roleOf(phrase.slice(0, 60)), parseAmount(phrase), isAddressLine(phrase), isName(phrase)]);
  }
  for (const phrase of phrases.slice(0, 600)) {
    const tokens = phrase.split(' ').map((text, i): Token => ({ text, page: 1, x: i * 20, right: i * 20 + 18, base: 50, size: 9, confidence: 1, box: { page: 1, x: 0, y: 0, w: 0.1, h: 0.1 } }));
    measure(phrase, () => headAt(contextOf([{ page: 1, width: 612, height: 792, tokens }], true, []).rows, 0, true));
  }
  expect(slowest.ms, slowest.text).toBeLessThan(120);
});

# Reading invoices

Turns one supplier invoice (PDF, PNG, JPG or TIFF) into fields and lines with a confidence each. Everything happens on the machine it runs on: the recognition data comes with the package, and nothing is ever downloaded or sent.

```ts
import { learn, readInvoice, ReadingError } from '@apex/reading';

const reading = await readInvoice(bytes, 'application/pdf', { ourNames: ['Hartwell Foods Inc.'], hints });
reading.fields.total; // { value: '17112.40', confidence: 0.98, box: { page: 1, x: 0.82, y: 0.74, w: 0.1, h: 0.01 } }

// A person corrected two fields. Keep the result with the supplier and pass it as `hints` next time.
const hints = learn(reading, { number: 'INV-10442', dueDate: '2026-04-03' }, hintsSoFar);
```

## What to know

- A confidence below 0.8 means that a person should look. Nothing is changed to make a sum come out right.
- Only two things can be there without standing on the page, and then without a `box`: the currency `USD` with 0.75 when the page names none, and what `learn` was told about the supplier itself.
- Credit memos come out with negative amounts and quantities, also when the page prints them without a minus. `problems` says so.
- `billTo` is the name of the billed company only. Phone numbers look like `216-555-0142`. Several printed taxes are added up.
- `total` is the total of this invoice, not what is left after a deposit and not a balance with earlier invoices.
- `engine` is `ocr` as soon as one page had to be read from its picture. Only then do words have a confidence.
- In some typefaces an S looks like a 5, and the recognizer then reads it wrong every time. `ocr/shapes.ts` compares the signs of invoice and order numbers with the amounts and words on the same page, and marks the number as unsure when it looks like the other sign. O and 0 cannot be told apart that way.
- A total that the other amounts contradict is never sure on a scan.
- An account number counts as a bank account only beside a routing number or with the word bank. `learn` remembers the place of bank details, never the numbers.

## Limits

Each call starts one thread and ends it before it returns. `src/limits.ts` holds the limits: 60 MB, 50 pages and 120 seconds unless the caller says otherwise, 60 million pixels for a picture, 1.8 GB growth of the process. Each of them ends in a `ReadingError` with a code and a message for the user. A scanned page takes about 5 seconds, a crowded one up to 15, and one reading needs up to 500 MB. Read one file at a time on a small server, and give long scans a longer `timeoutMs`.

## How it works

1. `pages/` opens the file. A PDF page with good text is used as it is. A page without text, with scrambled letters or with the hidden text of a scanner becomes a picture.
2. `ocr/` cleans and straightens the picture, reads it twice in different ways, and looks again where the two differ.
3. `layout/` sorts the words into rows and cells.
4. `fields/` finds labels, parties, the list of goods and the totals. Arithmetic decides between readings and sets the confidence.
5. `learn.ts` and `fields/hints.ts` remember where a corrected value stands and use it for the next invoice.

## Checking it

`pnpm test` takes about a minute. `pnpm accuracy` takes about a quarter of an hour and prints, for layouts nobody tuned the reader on, how many values are correct, wrong but sure, and uncertain. `accuracy/sets.ts` says which layouts are still unseen; keep them so, and look for causes in the others with `node build/accuracy/look.js`.

## Licenses of what it ships with

| Package | License |
| --- | --- |
| pdfjs-dist | Apache-2.0 |
| in it: Foxit fonts and JBIG2 BSD-3-Clause, OpenJPEG BSD-2-Clause, qcms and QuickJS MIT, color profile CC0 | |
| @napi-rs/canvas (contains Skia, BSD-3-Clause) | MIT |
| tesseract.js, tesseract.js-core, idb-keyval, wasm-feature-detect | Apache-2.0 |
| @tesseract.js-data/eng (data from Tesseract, Apache-2.0) | MIT |
| utif2, bmp-js, is-url, node-fetch, opencollective-postinstall, regenerator-runtime, tr46, whatwg-url, zlibjs | MIT |
| webidl-conversions | BSD-2-Clause |
| pako | MIT and Zlib |

One exception needs a step when the product is packed: `pdfjs-dist/standard_fonts/LiberationSans-*.ttf` is under the GPL v2 with a font exception. The reader never opens these four files. Delete them from what is shipped.

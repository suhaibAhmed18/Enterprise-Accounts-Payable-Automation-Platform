// For try.sh: takes an invoice out of the storage, reads it, makes a scan of it, and reads that too.
import { createCanvas, ImageData } from '/app/packages/reading/node_modules/@napi-rs/canvas/index.js';
import pg from 'pg';
import { PdfFile } from '/app/packages/reading/dist/pages/pdf.js';
import { readInvoice } from '@apex/reading';
import { readConfig } from '/app/apps/api/dist/core/config.js';
import { FileStore } from '/app/apps/api/dist/core/files.js';

const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
const { rows: [file] } = await db.query("select f.place, f.key, f.sha256, i.number, i.total from app.invoices i join app.files f on f.id = i.file_id where f.type = 'application/pdf' and i.state = 'posted' order by i.id limit 1");
await db.end();
const pdf = new Uint8Array(await new FileStore(readConfig(), console).get(file));

const { picture } = await (await PdfFile.open(pdf.slice())).image(1, 200);
const canvas = createCanvas(picture.width, picture.height);
const rgba = new Uint8ClampedArray(picture.width * picture.height * 4).fill(255);
picture.data.forEach((shade, i) => { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = shade; });
canvas.getContext('2d').putImageData(new ImageData(rgba, picture.width, picture.height), 0, 0);

for (const [name, bytes, type] of [['page', pdf, 'application/pdf'], ['scan', canvas.toBuffer('image/png'), 'image/png']]) {
  const start = Date.now();
  const { fields, engine } = await readInvoice(bytes, type);
  const right = fields.number?.value === file.number && Number(fields.total?.value) === Number(file.total);
  console.log(`The ${name} was read by ${engine} in ${((Date.now() - start) / 1000).toFixed(1)} s: ${fields.number?.value}, ${fields.total?.value}`);
  if (!right) { console.error(`It should be ${file.number}, ${file.total}.`); process.exit(1); }
}

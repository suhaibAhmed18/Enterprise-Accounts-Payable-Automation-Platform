import { dec, showMoney, showQuantity } from '@apex/shared';
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib';

export interface DemoInvoice {
  supplier: { name: string; street: string; city: string; phone: string; email: string; taxId?: string; style: 0 | 1 | 2 | 3 };
  to: { name: string; street: string; city: string };
  number: string;
  date: string;
  dueDate: string;
  order?: string;
  lines: [description: string, quantity: string, price: string][];
  taxRate?: string;
  bank?: { name: string; routing: string; account: string };
  note?: string;
}
const INKS = [rgb(0.1, 0.1, 0.12), rgb(0.05, 0.28, 0.42), rgb(0.42, 0.12, 0.1), rgb(0.12, 0.33, 0.2)];
const day = (d: string, style: number) => { const [y, m, n] = d.split('-').map(Number) as [number, number, number]; const t = new Date(Date.UTC(y, m - 1, n)); return style % 2 ? `${String(m).padStart(2, '0')}/${String(n).padStart(2, '0')}/${y}` : t.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }); };
const WORDS = [['Invoice', 'Invoice number', 'Invoice date', 'Due date', 'Your order'], ['INVOICE', 'Invoice #', 'Date', 'Payment due', 'P.O. Number'], ['Invoice', 'Invoice No.', 'Invoice Date', 'Due Date', 'Customer PO'], ['Invoice', 'Number', 'Issued', 'Due', 'PO']] as const;

/** Draws an invoice the way four different suppliers would. For demonstrations, with invented companies only. */
export async function draw(v: DemoInvoice): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Invoice ${v.number}`);
  const serif = v.supplier.style === 2;
  const font = await doc.embedFont(serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await doc.embedFont(serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const page = doc.addPage([612, 792]);
  const ink = INKS[v.supplier.style]!;
  const gray = rgb(0.38, 0.4, 0.43);
  const words = WORDS[v.supplier.style]!;
  const put = (text: string, x: number, y: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; right?: boolean } = {}) => {
    const f = o.font ?? font;
    const size = o.size ?? 10;
    page.drawText(text, { x: o.right ? x - f.widthOfTextAtSize(text, size) : x, y, size, font: f, color: o.color ?? rgb(0.1, 0.1, 0.12) });
  };
  const rule = (p: PDFPage, y: number, thickness = 0.7, color = gray) => p.drawLine({ start: { x: 54, y }, end: { x: 558, y }, thickness, color });
  const usd = (a: string) => showMoney(a);

  if (v.supplier.style === 1) page.drawRectangle({ x: 0, y: 706, width: 612, height: 86, color: ink });
  const white = v.supplier.style === 1 ? rgb(1, 1, 1) : undefined;
  put(v.supplier.name, 54, 744, { size: 17, font: bold, color: white ?? ink });
  put(`${v.supplier.street}, ${v.supplier.city}`, 54, 728, { size: 9.5, color: white ?? gray });
  put(`${v.supplier.phone}   ${v.supplier.email}${v.supplier.taxId ? `   Tax ID ${v.supplier.taxId}` : ''}`, 54, 715, { size: 9.5, color: white ?? gray });
  put(words[0], 558, 742, { size: 22, right: true, color: white ?? gray });

  put('Bill to', 54, 668, { font: bold });
  [v.to.name, v.to.street, v.to.city].forEach((t, i) => put(t, 54, 653 - i * 14));
  const facts: [string, string][] = [[words[1], v.number], [words[2], day(v.date, v.supplier.style)], [words[3], day(v.dueDate, v.supplier.style)], ...(v.order ? ([[words[4], v.order]] as [string, string][]) : [])];
  facts.forEach(([k, x], i) => { put(k, 360, 668 - i * 15, { color: gray }); put(x, 558, 668 - i * 15, { right: true, font: i === 0 ? bold : font }); });

  let y = 578;
  put('Description', 54, y, { font: bold });
  put('Qty', 372, y, { font: bold, right: true });
  put(v.supplier.style === 3 ? 'Unit price' : 'Price', 462, y, { font: bold, right: true });
  put('Amount', 558, y, { font: bold, right: true });
  rule(page, y - 7, 1.2, ink);
  let subtotal = dec(0);
  for (const [description, quantity, price] of v.lines) {
    y -= 24;
    const amount = dec(quantity).times(price).toFixed(2);
    subtotal = subtotal.plus(amount);
    put(description, 54, y);
    put(showQuantity(quantity), 372, y, { right: true });
    put(showMoney(price, 'USD', { price: true }), 462, y, { right: true });
    put(usd(amount), 558, y, { right: true });
    rule(page, y - 8, 0.4, rgb(0.8, 0.82, 0.85));
  }
  const tax = v.taxRate ? subtotal.times(v.taxRate).div(100).toFixed(2) : '0.00';
  const total = subtotal.plus(tax).toFixed(2);
  y -= 34;
  for (const [k, a, strong] of [['Subtotal', subtotal.toFixed(2), false], [v.taxRate ? `Sales tax ${v.taxRate}%` : 'Sales tax', tax, false], [v.supplier.style === 1 ? 'Amount due' : 'Total due', total, true]] as const) {
    if (strong) page.drawLine({ start: { x: 380, y: y + 13 }, end: { x: 558, y: y + 13 }, thickness: 1, color: ink });
    put(k, 380, y, { font: strong ? bold : font, size: strong ? 12 : 10 });
    put(usd(a), 558, y, { right: true, font: strong ? bold : font, size: strong ? 12 : 10 });
    y -= 18;
  }
  y -= 22;
  if (v.bank) {
    put('Remit to', 54, y, { font: bold });
    put(`${v.supplier.name}, ${v.bank.name}`, 54, y - 15);
    put(`Routing number ${v.bank.routing}`, 54, y - 29);
    put(`Account number ${v.bank.account}`, 54, y - 43);
  }
  if (v.note) put(v.note, 54, 70, { size: 9, color: gray });
  return doc.save();
}
export const totalOf = (v: DemoInvoice): { subtotal: string; tax: string; total: string } => {
  const subtotal = v.lines.reduce((s, [, q, p]) => s.plus(dec(q).times(p).toFixed(2)), dec(0));
  const tax = v.taxRate ? subtotal.times(v.taxRate).div(100).toDecimalPlaces(2) : dec(0);
  return { subtotal: subtotal.toFixed(2), tax: tax.toFixed(2), total: subtotal.plus(tax).toFixed(2) };
};

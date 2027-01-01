import type { FieldName } from '../../src/types.js';
import { Random } from './random.js';

export interface Party {
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  fax: string;
  email: string;
  web: string;
  taxId: string;
}

export interface Item {
  code: string;
  description: string;
  unit: string;
  quantity: number;
  /** Dollars, up to four decimals. */
  price: number;
  /** Cents. */
  amount: number;
}

/** Everything one invoice says. Money is in cents; on a credit memo all of it is negative. */
export interface Invoice {
  supplier: Party;
  buyer: Party;
  shipTo: Party;
  number: string;
  date: Date;
  due: Date;
  terms: string;
  order: string;
  customer: string;
  items: Item[];
  subtotal: number;
  discount: number;
  freight: number;
  taxRate: number;
  tax: number;
  total: number;
  bank: { name: string; routing: string; account: string };
  credit: boolean;
}

export interface TruthLine {
  description: string;
  itemNumber?: string;
  quantity: string | null;
  unitPrice: string | null;
  amount: string | null;
}

export interface Truth {
  fields: Partial<Record<FieldName, string>>;
  lines: TruthLine[];
  ourNames: string[];
}

export interface Pools {
  suppliers: { name: string; domain: string; goods: string }[];
  buyers: string[];
  goods: Record<string, [code: string, description: string, unit: string, price: number][]>;
  streets: string[];
  places: [city: string, state: string, zip: string, area: string][];
  banks: string[];
}

export interface InvoiceOptions {
  pools: Pools;
  goods?: string;
  items?: [number, number];
  discount?: number;
  freight?: [number, number];
  taxRate?: number;
  taxOnFreight?: boolean;
  credit?: boolean;
  wholeUnits?: boolean;
  /** Net days. */
  terms?: number;
  number?: (random: Random) => string;
  order?: (random: Random) => string;
}

export const cents = (amount: number) => Math.round(Number((amount * 100).toFixed(6)));

export function routingNumber(random: Random): string {
  const start = `${random.pick(['02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '26', '31'])}${random.digits(6)}`;
  const weights = [3, 7, 1, 3, 7, 1, 3, 7];
  const sum = weights.reduce((total, weight, i) => total + weight * Number(start[i]), 0);
  return start + ((10 - (sum % 10)) % 10);
}

function party(random: Random, pools: Pools, name: string, domain: string): Party {
  const [city, state, zip, area] = random.pick(pools.places);
  return {
    name,
    street: `${random.int(100, 9899)} ${random.pick(pools.streets)}`,
    city,
    state,
    zip,
    phone: `${area}-${random.int(200, 989)}-${random.digits(4)}`,
    fax: `${area}-${random.int(200, 989)}-${random.digits(4)}`,
    email: `${random.pick(['billing', 'ar', 'accounting', 'invoices', 'receivables'])}@${domain}`,
    web: `www.${domain}`,
    taxId: `${random.int(10, 95)}-${random.digits(7)}`,
  };
}

const domainOf = (name: string) => `${name.toLowerCase().replace(/\b(inc|llc|corp|co|ltd|lp)\b/g, '').replace(/[^a-z]/g, '')}.com`;

export function makeInvoice(random: Random, options: InvoiceOptions): Invoice {
  const { pools } = options;
  const choice = random.pick(options.goods ? pools.suppliers.filter((s) => s.goods === options.goods) : pools.suppliers);
  const supplier = party(random, pools, choice.name, choice.domain);
  const buyerName = random.pick(pools.buyers);
  const buyer = party(random, pools, buyerName, domainOf(buyerName));
  const shipTo = { ...party(random, pools, buyerName, domainOf(buyerName)) };
  const sign = options.credit ? -1 : 1;

  const stock = random.shuffled(pools.goods[choice.goods]!);
  const [least, most] = options.items ?? [2, 7];
  const items: Item[] = Array.from({ length: random.int(least, most) }, (_, i) => {
    const [code, description, unit, base] = stock[i % stock.length]!;
    const exact = base * (0.8 + random.next() * 0.6);
    const price = base < 1 ? Math.round(exact * 10000) / 10000 : Math.round(exact * 100) / 100;
    const most = base > 400 ? 6 : base > 40 ? 24 : base < 1 ? 5000 : 150;
    const quantity = options.wholeUnits === false && random.chance(0.4) ? random.int(2, most * 4) / 4 : random.int(1, most);
    return { code, description, unit, quantity: sign * quantity, price, amount: sign * cents(price * quantity) };
  });
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const discount = options.discount ? Math.round((subtotal * options.discount) / 100) : 0;
  const freight = options.freight ? sign * random.int(options.freight[0] * 100, options.freight[1] * 100) : 0;
  const taxRate = options.taxRate ?? 0;
  const tax = Math.round(((subtotal - discount + (options.taxOnFreight ? freight : 0)) * taxRate) / 100);

  const date = new Date(Date.UTC(random.int(2024, 2026), random.int(0, 11), random.int(1, 28)));
  const days = options.terms ?? random.pick([10, 15, 30, 30, 45, 60]);
  const due = new Date(date.getTime() + days * 86400000);
  return {
    supplier,
    buyer,
    shipTo,
    number: options.number?.(random) ?? `INV-${random.digits(5)}`,
    date,
    due,
    terms: days === 0 ? 'Due on receipt' : `Net ${days}`,
    order: options.order?.(random) ?? `PO-${random.digits(5)}`,
    customer: `C${random.digits(5)}`,
    items,
    subtotal,
    discount,
    freight,
    taxRate,
    tax,
    total: subtotal - discount + freight + tax,
    bank: { name: random.pick(pools.banks), routing: routingNumber(random), account: String(random.int(1, 9)) + random.digits(random.int(7, 11)) },
    credit: options.credit ?? false,
  };
}

export const plain = (amount: number) => (amount / 100).toFixed(2);
export const iso = (date: Date) => date.toISOString().slice(0, 10);

/** What a perfect reading of the invoice says. `omit` names what the layout does not print. */
export function truthOf(invoice: Invoice, omit: (FieldName | 'quantity' | 'unitPrice' | 'itemNumber')[] = []): Truth {
  const all: Partial<Record<FieldName, string>> = {
    supplierName: invoice.supplier.name,
    supplierTaxId: invoice.supplier.taxId,
    supplierEmail: invoice.supplier.email,
    supplierPhone: invoice.supplier.phone,
    billTo: invoice.buyer.name,
    number: invoice.number,
    date: iso(invoice.date),
    dueDate: iso(invoice.due),
    orderNumber: invoice.order,
    currency: 'USD',
    subtotal: plain(invoice.subtotal),
    freight: plain(invoice.freight),
    tax: plain(invoice.tax),
    taxRate: String(invoice.taxRate),
    total: plain(invoice.total),
    routingNumber: invoice.bank.routing,
    accountNumber: invoice.bank.account,
  };
  for (const name of omit) delete all[name as FieldName];
  return {
    fields: all,
    lines: invoice.items.map((item) => ({
      description: item.description,
      ...(omit.includes('itemNumber') ? {} : { itemNumber: item.code }),
      quantity: omit.includes('quantity') ? null : String(item.quantity),
      unitPrice: omit.includes('unitPrice') ? null : String(item.price),
      amount: plain(item.amount),
    })),
    ourNames: [invoice.buyer.name],
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export type DateStyle = 'mm/dd/yyyy' | 'm/d/yy' | 'm/d/yyyy' | 'mm-dd-yyyy' | 'Month d, yyyy' | 'Mon d, yyyy' | 'dd-Mon-yyyy' | 'yyyy-mm-dd' | 'dd Mon yy';

export function dateText(date: Date, style: DateStyle): string {
  const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  const two = (n: number) => String(n).padStart(2, '0');
  const month = MONTHS[m - 1]!;
  switch (style) {
    case 'mm/dd/yyyy': return `${two(m)}/${two(d)}/${y}`;
    case 'm/d/yy': return `${m}/${d}/${two(y % 100)}`;
    case 'm/d/yyyy': return `${m}/${d}/${y}`;
    case 'mm-dd-yyyy': return `${two(m)}-${two(d)}-${y}`;
    case 'Month d, yyyy': return `${month} ${d}, ${y}`;
    case 'Mon d, yyyy': return `${month.slice(0, 3)} ${d}, ${y}`;
    case 'dd-Mon-yyyy': return `${two(d)}-${month.slice(0, 3)}-${y}`;
    case 'yyyy-mm-dd': return iso(date);
    case 'dd Mon yy': return `${two(d)} ${month.slice(0, 3).toUpperCase()} ${two(y % 100)}`;
  }
}

export interface MoneyStyle {
  sign?: string;
  negative?: 'minus' | 'parens' | 'trailing' | 'CR';
  commas?: boolean;
}

export function money(amount: number, { sign = '', negative = 'minus', commas = true }: MoneyStyle = {}): string {
  const [whole, part] = (Math.abs(amount) / 100).toFixed(2).split('.') as [string, string];
  const text = `${sign}${commas ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole}.${part}`;
  if (amount >= 0) return text;
  switch (negative) {
    case 'minus': return `-${text}`;
    case 'parens': return `(${text})`;
    case 'trailing': return `${text}-`;
    case 'CR': return `${text} CR`;
  }
}

/** A unit price with at least two and at most four decimals. */
export const priceText = (price: number, sign = '') => {
  const long = price.toFixed(4).replace(/0{1,2}$/, '');
  const [whole, part] = long.split('.') as [string, string];
  return `${sign}${whole.replace(/\B(?=(\d{3})+$)/g, ',')}.${part}`;
};

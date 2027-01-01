/** Where something stands: page from 1, the rest as fractions of the page as displayed, from its top left corner. */
export interface Box {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Found {
  value: string;
  /** From 0 to 1. Below 0.8 a person should look at it. */
  confidence: number;
  box?: Box;
}

export type FieldName =
  | 'supplierName'
  | 'supplierTaxId'
  | 'supplierEmail'
  | 'supplierPhone'
  | 'billTo'
  | 'number'
  | 'date'
  | 'dueDate'
  | 'orderNumber'
  | 'currency'
  | 'subtotal'
  | 'freight'
  | 'tax'
  | 'taxRate'
  | 'total'
  | 'routingNumber'
  | 'accountNumber';

export interface ReadLine {
  description: string;
  itemNumber?: string;
  quantity: string | null;
  unitPrice: string | null;
  amount: string | null;
  confidence: number;
  box?: Box;
}

export interface Word {
  text: string;
  page: number;
  box: Box;
  /** Only for words read from an image, from 0 to 1. */
  confidence?: number;
}

export interface Reading {
  /** 'ocr' as soon as one page had to be read from its image. */
  engine: 'text' | 'ocr';
  pages: number;
  fields: Partial<Record<FieldName, Found>>;
  lines: ReadLine[];
  words: Word[];
  /** What a person should know about this reading, in plain words. */
  problems: string[];
}

export type FileType = 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/tiff';

export interface ReadOptions {
  /** What people corrected on earlier invoices of this supplier, from `learn`. */
  hints?: LayoutHints;
  /** More pages than this are refused. 50 unless set. */
  maxPages?: number;
  /** 120000 unless set. */
  timeoutMs?: number;
  /** Names of the buying companies, which are never the supplier. */
  ourNames?: string[];
}

/** Where a value stood on one supplier's layout. Plain JSON, so it can be stored as it is. */
export interface FieldHint {
  /** The label next to the value, in lower case and without punctuation. Empty when there was none. */
  label: string;
  /** Where the value stands from its label. */
  side: 'right' | 'below' | 'none';
  /** Place of the value on its page. */
  x: number;
  y: number;
  /** Counted from the last page when the value stood on it, so longer invoices still fit. */
  page: 'first' | 'last' | 'any';
  /** The shape of the value, such as "AA-99999". */
  shape: string;
  /** How often people confirmed this place. */
  seen: number;
}

export interface LayoutHints {
  version: 1;
  /** Words that always stand in the same place on this layout, to recognize it again. */
  anchors: { text: string; x: number; y: number }[];
  fields: Partial<Record<FieldName, FieldHint[]>>;
  /** Places that were read by mistake before. */
  avoid: Partial<Record<FieldName, FieldHint[]>>;
  /** Facts about the supplier itself that the page does not print as text, such as a name inside a logo. */
  fixed: Partial<Record<'supplierName' | 'supplierTaxId' | 'supplierEmail' | 'supplierPhone' | 'currency', string>>;
}

import type { Item, Party } from './invoice.js';
import type { Sheet, TextStyle } from './sheet.js';

/** Lines under each other. Gives back the baseline after the last one. */
export function stack(sheet: Sheet, x: number, y: number, lines: (string | false | undefined)[], style: TextStyle & { leading?: number } = {}): number {
  const leading = style.leading ?? (style.size ?? 9) * 1.3;
  for (const line of lines) {
    if (!line) continue;
    sheet.text(x, y, line, style);
    y += leading;
  }
  return y;
}

export const address = (party: Party) => [party.street, `${party.city}, ${party.state} ${party.zip}`];

export interface Column {
  head: string | string[];
  /** Left edge and width; numbers stand at the right edge. */
  x: number;
  w: number;
  align?: 'left' | 'right' | 'center';
  headAlign?: 'left' | 'right' | 'center';
  value: (item: Item, index: number) => string;
}

export interface TableStyle {
  size?: number;
  leading?: number;
  gap?: number;
  head?: { fill?: string; color?: string; bold?: boolean; rules?: boolean; size?: number };
  grid?: boolean;
  zebra?: string;
  rules?: boolean;
  /** Rows stop here and go on the next page. */
  bottom?: number;
  /** Draws the top of a following page and gives back where the table goes on. */
  onNextPage?: (sheet: Sheet) => number;
  repeatHead?: boolean;
  /** Extra lines under the description of an item. */
  below?: (item: Item, index: number) => string[];
}

const at = (column: Column, align: 'left' | 'right' | 'center') =>
  align === 'right' ? column.x + column.w - 2 : align === 'center' ? column.x + column.w / 2 : column.x + 2;

export function table(sheet: Sheet, y: number, columns: Column[], items: Item[], style: TableStyle = {}): number {
  const size = style.size ?? 9;
  const leading = style.leading ?? size * 1.25;
  const gap = style.gap ?? 5;
  const left = Math.min(...columns.map((c) => c.x));
  const right = Math.max(...columns.map((c) => c.x + c.w));
  const headSize = style.head?.size ?? size;

  const head = (from: number) => {
    const rows = Math.max(...columns.map((c) => (Array.isArray(c.head) ? c.head.length : 1)));
    const height = rows * headSize * 1.2 + 7;
    if (style.head?.fill) sheet.box(left, from, right - left, height, { fill: style.head.fill });
    if (style.head?.rules) {
      sheet.rule(left, from, right, from);
      sheet.rule(left, from + height, right, from + height);
    }
    for (const column of columns) {
      const align = column.headAlign ?? column.align ?? 'left';
      const lines = Array.isArray(column.head) ? column.head : [column.head];
      lines.forEach((text, i) =>
        sheet.text(at(column, align), from + headSize + 2 + (rows - lines.length + i) * headSize * 1.2, text, {
          size: headSize,
          align,
          bold: style.head?.bold ?? true,
          color: style.head?.color ?? '#000000',
        }),
      );
    }
    if (style.grid) for (const column of columns) sheet.box(column.x, from, column.w, height, { stroke: '#555555' });
    return from + height;
  };

  y = head(y);
  items.forEach((item, index) => {
    const cells = columns.map((column) => sheet.split(column.value(item, index), column.w - 4, { size }));
    const extra = style.below?.(item, index) ?? [];
    const wide = columns.reduce((best, c, i) => (c.w > columns[best]!.w ? i : best), 0);
    cells[wide]!.push(...extra);
    const height = Math.max(...cells.map((c) => c.length)) * leading + gap;
    if (style.bottom && y + height > style.bottom) {
      sheet.nextPage();
      y = style.onNextPage?.(sheet) ?? 50;
      if (style.repeatHead !== false) y = head(y);
    }
    if (style.zebra && index % 2 === 1) sheet.box(left, y, right - left, height, { fill: style.zebra });
    columns.forEach((column, c) => {
      const align = column.align ?? 'left';
      cells[c]!.forEach((text, i) => sheet.text(at(column, align), y + gap / 2 + size * 0.85 + i * leading, text, { size, align }));
    });
    if (style.grid) for (const column of columns) sheet.box(column.x, y, column.w, height, { stroke: '#555555' });
    else if (style.rules) sheet.rule(left, y + height, right, y + height, 0.4, '#999999');
    y += height;
  });
  return y;
}

/** Labels on the left and amounts on the right, as at the foot of an invoice. */
export function totals(
  sheet: Sheet,
  y: number,
  labelX: number,
  amountX: number,
  rows: ([label: string, amount: string, strong?: boolean] | false)[],
  style: TextStyle & { leading?: number; labelAlign?: 'left' | 'right'; grid?: number } = {},
): number {
  const leading = style.leading ?? (style.size ?? 9) * 1.6;
  for (const row of rows) {
    if (!row) continue;
    const [label, amount, strong] = row;
    if (style.grid) sheet.box(labelX - 4, y - leading * 0.72, amountX - labelX + 8, leading, { stroke: '#555555' });
    sheet.text(labelX, y, label, { ...style, align: style.labelAlign ?? 'left', bold: strong ?? false });
    sheet.text(amountX, y, amount, { ...style, align: 'right', bold: strong ?? false });
    y += leading;
  }
  return y;
}

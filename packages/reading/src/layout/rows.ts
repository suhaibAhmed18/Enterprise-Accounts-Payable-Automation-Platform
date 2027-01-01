import type { PageTokens, Token } from './tokens.js';

/** Words that stand together without a wide gap, such as a label, a value or a line of an address. */
export interface Cell {
  tokens: Token[];
  text: string;
  page: number;
  x: number;
  right: number;
  base: number;
  size: number;
  row: Row;
  /** Position in its row. */
  index: number;
}

export interface Row {
  page: number;
  /** Position among all rows of the document. */
  index: number;
  base: number;
  size: number;
  cells: Cell[];
  tokens: Token[];
}

export interface PageRows {
  page: number;
  width: number;
  height: number;
  rows: Row[];
}

/** A gap wider than this many letter sizes starts a new cell. */
const GAP = 1.15;

export const textOf = (tokens: Token[]) => tokens.map((t) => t.text).join(' ');

/** Sorts the words of a page into rows and cells. */
export function rowsOf({ page, width, height, tokens }: PageTokens, firstRow: number): PageRows {
  const sorted = [...tokens].sort((a, b) => a.base - b.base);
  const groups: { base: number; size: number; tokens: Token[] }[] = [];
  for (const token of sorted) {
    let best: (typeof groups)[number] | undefined;
    for (let i = groups.length - 1; i >= 0 && groups[i]!.base > token.base - token.size * 2; i--) {
      const group = groups[i]!;
      const reach = Math.max(Math.min(group.size, token.size), Math.max(group.size, token.size) * 0.6) * 0.38;
      const apart = Math.abs(group.base - token.base);
      if (apart > reach || (best && Math.abs(best.base - token.base) <= apart)) continue;
      // Words over each other are two rows, unless they stand on exactly the same line.
      if (apart > token.size * 0.04 && group.tokens.some((t) => Math.min(t.right, token.right) - Math.max(t.x, token.x) > token.size * 0.5)) continue;
      best = group;
    }
    if (best) {
      best.tokens.push(token);
      best.base = best.tokens.reduce((sum, t) => sum + t.base, 0) / best.tokens.length;
      best.size = Math.max(best.size, token.size);
    } else groups.push({ base: token.base, size: token.size, tokens: [token] });
  }
  groups.sort((a, b) => a.base - b.base);

  const rows = groups.map((group, i) => {
    const row: Row = { page, index: firstRow + i, base: group.base, size: group.size, cells: [], tokens: [] };
    row.tokens = joinSpaced(group.tokens.sort((a, b) => a.x - b.x));
    let cell: Token[] = [];
    const close = () => {
      if (cell.length) row.cells.push(cellOf(cell, row));
      cell = [];
    };
    for (const token of row.tokens) {
      const before = cell.at(-1);
      if (before && token.x - before.right > GAP * Math.min(before.size, token.size)) close();
      cell.push(token);
    }
    close();
    return row;
  });
  return { page, width, height, rows };
}

export function cellOf(tokens: Token[], row: Row, index = row.cells.length): Cell {
  return {
    tokens,
    text: textOf(tokens),
    page: row.page,
    x: tokens[0]!.x,
    right: Math.max(...tokens.map((t) => t.right)),
    base: row.base,
    size: Math.max(...tokens.map((t) => t.size)),
    row,
    index,
  };
}

/** I N V O I C E is one word. */
function joinSpaced(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; ) {
    let end = i;
    while (end < tokens.length && /^[A-Z]$/.test(tokens[end]!.text) && (end === i || tokens[end]!.x - tokens[end - 1]!.right < tokens[end]!.size * 1.3)) end++;
    if (end - i >= 4) {
      const run = tokens.slice(i, end);
      const first = run[0]!;
      const last = run.at(-1)!;
      out.push({ ...first, text: run.map((t) => t.text).join(''), right: last.right, box: { ...first.box, w: last.box.x + last.box.w - first.box.x } });
      i = end;
    } else out.push(tokens[i++]!);
  }
  return out;
}

/** How much two stretches share, as a part of the shorter one. */
export function overlap(a: { x: number; right: number }, b: { x: number; right: number }): number {
  const shared = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  return shared / Math.max(1, Math.min(a.right - a.x, b.right - b.x));
}

import { cellOf, type Cell, type Row } from '../layout/rows.js';
import { siteName } from '../values/codes.js';
import type { Context } from './context.js';
import { addressUnder, fitsSite, isName, LEGAL, nameText, pieces, TITLES, TRADE } from './names.js';
import type { Block } from './parties.js';
import { roleOf } from './roles.js';
import { likeness, nameKey, phraseOf, sameCompany } from './words.js';

export interface Name {
  cell: Cell;
  text: string;
  score: number;
  /** Separate reasons to believe it. */
  signs: number;
  /** Something about it does not fit, as after a misread letter. */
  doubtful: boolean;
}

/** Web and mail addresses on the page that are not the buyer's. */
function sitesOf(context: Context, buyers: Set<Cell>): string[] {
  const own = new Set<string>();
  const foreign = new Set<string>();
  for (const row of context.rows) for (const cell of row.cells) for (const token of cell.tokens) {
    const site = siteName(token.text);
    if (site) (buyers.has(cell) ? foreign : own).add(site);
  }
  return [...own].filter((site) => !foreign.has(site));
}

/** Finds the sender: by its letters, its legal form, its address, its web address, and where else its name stands. */
export function readSupplier(context: Context, goods: Set<Row>, blocks: Block[], buyers: Set<Cell>, isBuyer: (text: string) => boolean): Name | null {
  const sites = sitesOf(context, buyers);
  const senders = blocks.filter((b) => b.kind === 'remitTo' || b.kind === 'from');
  const names: Name[] = [];
  for (const row of context.rows) {
    if (goods.has(row)) continue;
    for (const cell of row.cells) {
      if (buyers.has(cell)) continue;
      const label = context.labelsOf.get(row)!.find((l) => l.cell === cell && l.from === 0);
      // Another label in front means that this is another thing.
      if (label && label.kind !== 'remitTo' && label.kind !== 'from') continue;
      const rest = label ? cell.tokens.slice(label.to) : cell.tokens;
      if (!rest.length) continue;
      const block = senders.find((b) => (label && b.label.cell === cell) || b.lines.slice(0, 2).includes(cell));
      const first = !!block && (block.lines[0] === cell || block.label.cell === cell);
      for (const part of pieces(cellOf(rest, row, cell.index))) {
        const name = rate(context, part, sites, block, first);
        if (name && !isBuyer(name.text)) names.push(name);
      }
    }
  }
  return best(names);
}

function rate(context: Context, cell: Cell, sites: string[], block: Block | undefined, first: boolean): Name | null {
  const text = nameText(cell);
  if (!isName(text) || roleOf(phraseOf(cell.tokens, context.recognized))) return null;
  if (text.split(/\s+/).length > 9 || (/[.!?]$/.test(text) && !LEGAL.test(text))) return null;
  let score = 0;
  let signs = 0;
  const larger = cell.size / context.size;
  score += Math.min(1, Math.max(0, larger - 1) * 0.9);
  if (larger >= 1.25 && cell.page === 1) signs++;
  if (LEGAL.test(text)) {
    score += 0.6;
    signs++;
  } else if (TRADE.test(text)) {
    score += 0.35;
    signs += 0.5;
  }
  const place = cell.base / context.pages[0]!.height;
  if (cell.page === 1 && place < 0.3) score += 0.45 * (1 - place / 0.3) + 0.15;
  if (addressUnder(context, cell)) {
    score += 0.5;
    signs++;
  }
  if (sites.some((site) => fitsSite(text, site))) {
    score += 1;
    signs += 1.5;
  }
  if (block) {
    score += block.kind === 'from' ? 1 : first ? 0.7 : 0.1;
    signs++;
  }
  if (/^[a-z]/.test(text)) score -= 0.5;
  // A sentence and not a name.
  if (/\b(?:please|thank|your|our|this|the following|for|with|are|is|be|to)\b/i.test(text) && !LEGAL.test(text)) score -= 0.9;
  return { cell, text, score, signs, doubtful: context.recognized && (isMisread(cell, text, sites) || /,$/.test(cell.text)) };
}

/** "Fastencr" beside fastener.com, or a heading that breaks off in the middle. */
function isMisread(cell: Cell, text: string, sites: string[]): boolean {
  const joined = nameKey(text).replaceAll(' ', '');
  const near = sites.some((site) => (!joined.includes(site) && !site.includes(joined) && likeness(joined, site) > 0.75) || (site.startsWith(joined) && site.length > joined.length + 3));
  const next = cell.row.cells[cell.index + 1];
  const goesOn = !!next && Math.abs(next.size / cell.size - 1) < 0.2 && next.x - cell.right < 9 * cell.size && !TITLES.test(next.text) && !/\d/.test(next.text);
  return near || goesOn;
}

/** The same name in several places is the strongest sign of all. */
function best(names: Name[]): Name | null {
  const groups: Name[][] = [];
  for (const name of [...names].sort((a, b) => b.score - a.score)) {
    const group = groups.find((g) => sameCompany(g[0]!.text, name.text));
    if (group) group.push(name);
    else groups.push([name]);
  }
  const ranked = groups
    .map((group) => {
      const top = { ...group[0]! };
      top.signs = Math.max(...group.map((n) => n.signs));
      if (group.length > 1) {
        top.score += 0.5;
        top.signs += 1;
        // The name with its legal form is worth more than a short heading.
        const full = LEGAL.test(top.text) ? undefined : group.find((n) => LEGAL.test(n.text) && n.signs >= 1);
        if (full) Object.assign(top, { cell: full.cell, text: full.text });
      }
      return top;
    })
    .sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  if (!first) return null;
  const { signs } = first;
  const lead = first.score - (second?.score ?? 0);
  const sure = signs >= 3 ? 0.97 : signs >= 2 ? 0.93 : signs >= 1.5 ? 0.86 : signs >= 1 ? 0.7 : 0.45;
  return { ...first, score: sure * (lead < 0.25 ? 0.72 : lead < 0.45 ? 0.9 : 1) * (first.doubtful ? 0.75 : 1) };
}

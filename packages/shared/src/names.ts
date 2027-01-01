// Comparing names and numbers that people and machines write in different ways.

const LEGAL = /\b(inc|incorporated|llc|l l c|ltd|limited|corp|corporation|co|company|lp|llp|plc|gmbh|pllc|the)\b/g;
/** "Cascade Rack & Shelving, Inc." and "CASCADE RACK AND SHELVING" are the same supplier. */
export const nameKey = (name: string): string =>
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(LEGAL, ' ').replace(/\band\b/g, ' ').replace(/\s+/g, ' ').trim();
/** "INV-0048213" and "48213" are the same invoice. Letters that are more than "invoice" stay, because CR-1 and DB-1 are not. */
export const numberKey = (number: string): string => {
  const plain = number.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(INVOICE|INV|NO)(?=\d)/, '');
  return plain.replace(/^([A-Z]*)0+(?=\d)/, '$1');
};

const pairs = (t: string) => {
  const out = new Map<string, number>();
  for (const word of t.split(' ')) for (let i = 0; i < word.length - 1; i += 1) { const p = word.slice(i, i + 2); out.set(p, (out.get(p) ?? 0) + 1); }
  return out;
};
/** 0 for nothing in common, 1 for the same. */
export function likeness(a: string, b: string): number {
  if (a === b) return a ? 1 : 0;
  const x = pairs(a);
  const y = pairs(b);
  let both = 0;
  let all = 0;
  for (const [p, n] of x) { both += Math.min(n, y.get(p) ?? 0); all += n; }
  for (const n of y.values()) all += n;
  return all ? (2 * both) / all : 0;
}

/** Suppliers with a similar name, the best first. Only the same name counts as found, a similar one is a suggestion. */
export function findByName<T extends { name: string }>(name: string, all: readonly T[], least = 0.72): { exact: T | null; similar: T[] } {
  const key = nameKey(name);
  if (!key) return { exact: null, similar: [] };
  const scored = all.map((s) => ({ s, score: likeness(key, nameKey(s.name)) })).filter((x) => x.score >= least).sort((p, q) => q.score - p.score);
  const exact = scored.filter((x) => x.score === 1);
  return { exact: exact.length === 1 ? exact[0]!.s : null, similar: scored.slice(0, 5).map((x) => x.s) };
}

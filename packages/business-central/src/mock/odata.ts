import { badRequest } from './refuse.js';

export type Row = Record<string, unknown>;

/** Options travel as XML names, see schemas.ts. */
export const option = (value: string): string =>
  value.replace(/[^A-Za-z0-9_]/g, (sign) => `_x${sign.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`);

export const etag = (id: string, version: number | string): string =>
  `W/"${Buffer.from(`44;${id};${version}`).toString('base64')}"`;

const comparisons: Record<string, (order: number) => boolean> = {
  eq: (order) => order === 0,
  ne: (order) => order !== 0,
  gt: (order) => order > 0,
  ge: (order) => order >= 0,
  lt: (order) => order < 0,
  le: (order) => order <= 0,
};

/** The part of $filter that Business Central documents for one value per field, joined with "and". */
export function filterRows(rows: Row[], filter: string | null): Row[] {
  if (!filter) return rows;
  const condition = /\s*(\w+) (eq|ne|gt|ge|lt|le) (?:'((?:[^']|'')*)'|([^\s']+))\s*(?:and|$)/gy;
  const tests: ((row: Row) => boolean)[] = [];
  while (condition.lastIndex < filter.length) {
    const match = condition.exec(filter);
    if (!match) throw badRequest(`Bad Request - Error in query syntax: ${filter}`, 'BadRequest_NotFound');
    const [, field = '', comparison = '', quoted, plain] = match;
    const wanted = quoted === undefined ? (plain ?? '') : quoted.replaceAll("''", "'");
    const isMoment = quoted === undefined && /^\d{4}-\d\d-\d\dT/.test(wanted);
    tests.push((row) => {
      if (!(field in row)) throw badRequest(`Could not find a property named '${field}'.`);
      const value = String(row[field]);
      const order = isMoment ? Date.parse(value) - Date.parse(wanted) : value < wanted ? -1 : value > wanted ? 1 : 0;
      return comparisons[comparison]!(order);
    });
  }
  return rows.filter((row) => tests.every((test) => test(row)));
}

/** One page, with an absolute link to the next. */
export function pageOf(rows: Row[], url: URL, prefer: string | undefined, serverSize: number): Row {
  const asked = Number(/odata\.maxpagesize=(\d+)/.exec(prefer ?? '')?.[1] ?? serverSize);
  const size = Math.min(asked, serverSize);
  const start = Number(url.searchParams.get('$skiptoken') ?? 0);
  const answer: Row = { '@odata.context': `${url.origin}${url.pathname}/$metadata`, value: rows.slice(start, start + size) };
  if (start + size < rows.length) {
    const next = new URL(url);
    next.searchParams.set('$skiptoken', String(start + size));
    answer['@odata.nextLink'] = next.href;
  }
  return answer;
}

import type { Row } from '../layout/rows.js';
import { unite, type Token } from '../layout/tokens.js';
import { parseAmount, plainNumber, type Amount } from '../values/amount.js';
import { round } from './candidates.js';
import { sureness, type Context } from './context.js';
import type { Item } from './lines.js';
import { amountsIn, check } from './numbers.js';
import { rowRole, type Goods } from './table.js';

/** Lines of an invoice without a head over its list: rows above the totals that end in an amount. */
export function readLooseGoods(context: Context): Goods {
  const items: Item[] = [];
  const rows = new Set<Row>();
  for (const row of context.rows) {
    const title = context.rows[row.index - 1];
    const role = rowRole(context, row);
    const numbers = row.tokens.map((token) => ({ token, amount: parseAmount(token.text) })).filter((n) => n.amount !== null) as { token: Token; amount: Amount }[];
    const last = numbers.at(-1);
    if (role === 'subtotal' || role === 'total') {
      if (last && items.length) break;
      continue;
    }
    if (!last || last.amount.decimals !== 2 || last.token !== row.tokens.at(-1) || role) continue;
    const front = row.tokens.filter((t) => !numbers.some((n) => n.token === t));
    let text = front.map((t) => t.text).join(' ').replace(/(?:^| )(?:[@xX=$]|USD)(?= |$)/g, ' ').trim();
    // On a receipt the name stands over its numbers.
    const named = !/[a-z]{3}/i.test(text) && numbers.length >= 2 && title && title.page === row.page && row.base - title.base < 2 * row.size && !amountsIn(title).length && !rows.has(title);
    if (named) text = title.tokens.map((t) => t.text).join(' ');
    if (!/[a-z]{3}/i.test(text) || context.labelsOf.get(row)!.some((l) => l.from === 0 && l.kind !== 'other')) continue;
    let pair: [Amount, Amount] | null = null;
    const rest = numbers.slice(0, -1);
    for (const a of rest) for (const b of rest) if (a !== b && a.amount.decimals <= b.amount.decimals && check(a.amount, b.amount, last.amount, '', null)) pair ??= [a.amount, b.amount];
    const box = unite([...(named ? title.tokens : []), ...row.tokens].map((t) => t.box));
    const description = pair || named ? text : row.tokens.slice(0, -1).map((t) => t.text).join(' ').replace(/\s*\$$/, '');
    items.push({
      line: {
        description,
        quantity: pair ? plainNumber(pair[0]) : null,
        unitPrice: pair ? pair[1].text : null,
        amount: last.amount.text,
        confidence: round((pair ? 0.85 : 0.6) * sureness([last.token])),
        ...(box ? { box } : {}),
      },
      amount: last.amount,
      agrees: pair ? true : null,
      complete: true,
      numbers: numbers.map((n) => n.token),
      tokens: row.tokens,
    });
    rows.add(row);
    if (named) rows.add(title);
  }
  return { items, rows };
}

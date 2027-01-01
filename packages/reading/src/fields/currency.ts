import type { Token } from '../layout/tokens.js';
import { valueOf, type Value } from './candidates.js';
import type { Context } from './context.js';

const CODES = /^\(?(USD|CAD|EUR|GBP|AUD|MXN|CHF|JPY|CNY)\)?[.,:;]?$/;
const SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', 'C$': 'CAD', 'CA$': 'CAD', 'CAD$': 'CAD', 'US$': 'USD', 'USD$': 'USD', 'A$': 'AUD' };

/** The currency the page names, or the US dollar when it only shows a dollar sign. */
export function readCurrency(context: Context): Value | undefined {
  const votes = new Map<string, { count: number; token: Token }>();
  let dollar: Token | undefined;
  let dollars = 0;
  let canada = false;
  for (const row of context.rows) {
    row.tokens.forEach((token, i) => {
      const code = CODES.exec(token.text)?.[1] ?? SIGNS[/^([A-Z]{0,3}[$€£¥])(?=[\d(-]|$)/.exec(token.text)?.[1] ?? ''] ?? (/^u\.?s\.?$/i.test(token.text) && /^(?:dollars|funds|currency)/i.test(row.tokens[i + 1]?.text ?? '') ? 'USD' : undefined);
      if (code) votes.set(code, { count: (votes.get(code)?.count ?? 0) + 1, token: votes.get(code)?.token ?? token });
      if (/^[-(]{0,2}\$/.test(token.text)) {
        dollar ??= token;
        dollars++;
      }
      if (/^(?:hst|gst|pst|canada|canadian)\b/i.test(token.text)) canada = true;
    });
  }
  const ranked = [...votes].sort((a, b) => b[1].count - a[1].count);
  const first = ranked[0];
  // One odd sign among many dollars is a misread dollar.
  if (first && first[0] !== 'USD' && context.recognized && dollar && dollars > first[1].count) return valueOf('USD', 0.85, [dollar], 1);
  // A sign is easy to recognize, whatever the digits beside it look like.
  if (first) return valueOf(first[0], ranked.length > 1 ? 0.6 : 0.97, [first[1].token], 1);
  if (dollar) return valueOf('USD', canada ? 0.5 : 0.94, [dollar], 1);
  // No sign at all: dollars are likely in this market, but nothing on the page says so.
  return canada ? undefined : valueOf('USD', 0.75, []);
}

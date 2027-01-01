import type { Found } from '../types.js';
import type { Context } from './context.js';
import { round } from './candidates.js';

const CODES = /^\(?(USD|CAD|EUR|GBP|AUD|MXN|CHF|JPY|CNY)\)?[.,:;]?$/;
const SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', 'C$': 'CAD', 'CA$': 'CAD', 'CAD$': 'CAD', 'US$': 'USD', 'USD$': 'USD', 'A$': 'AUD' };

/** The currency the page names, or the US dollar when it only shows a dollar sign. */
export function readCurrency(context: Context): Found | undefined {
  const votes = new Map<string, { count: number; token: Context['rows'][number]['tokens'][number] }>();
  let dollar: Context['rows'][number]['tokens'][number] | undefined;
  let canada = false;
  for (const row of context.rows) {
    row.tokens.forEach((token, i) => {
      const code = CODES.exec(token.text)?.[1] ?? SIGNS[/^([A-Z]{0,3}[$€£¥])(?=[\d(-]|$)/.exec(token.text)?.[1] ?? ''] ?? (/^u\.?s\.?$/i.test(token.text) && /^(?:dollars|funds|currency)/i.test(row.tokens[i + 1]?.text ?? '') ? 'USD' : undefined);
      if (code) votes.set(code, { count: (votes.get(code)?.count ?? 0) + 1, token: votes.get(code)?.token ?? token });
      if (/^[-(]{0,2}\$/.test(token.text)) dollar ??= token;
      if (/^(?:hst|gst|pst|canada|canadian)\b/i.test(token.text)) canada = true;
    });
  }
  const ranked = [...votes].sort((a, b) => b[1].count - a[1].count);
  const first = ranked[0];
  if (first) return { value: first[0], confidence: ranked.length > 1 ? 0.6 : 0.97, box: first[1].token.box };
  if (dollar) return { value: 'USD', confidence: round(canada ? 0.5 : 0.94), box: dollar.box };
  // No sign at all: dollars are likely in this market, but nothing on the page says so.
  return canada ? undefined : { value: 'USD', confidence: 0.75 };
}

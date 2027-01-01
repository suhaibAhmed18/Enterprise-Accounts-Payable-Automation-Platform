export interface Amount {
  /** Ten-thousandths of a dollar, so sums and four-decimal prices stay exact. */
  units: number;
  /** As plain decimal text with the decimals the page shows. */
  text: string;
  decimals: number;
  /** A currency sign, or a minus written the way money is. */
  money: boolean;
  /** The separators were unusual, as after a misread comma. */
  repaired: boolean;
}

export const UNITS = 10_000;
export const CENT = 100;

const NUMBER = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{1,6}))?$/;

/**
 * Reads one amount as written in the US: 1,234.50, $1,234.50, (1,234.50), 1,234.50-, 1,234.50 CR, USD 1,234.50.
 * Gives null for anything that is not clearly a number.
 */
export function parseAmount(source: string): Amount | null {
  // A star behind an amount points to a note.
  let text = source.trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, ' ').replace(/(?<=\d)\*+$/, '');
  let negative = false;
  let money = false;
  const take = (pattern: RegExp) => {
    const rest = text.replace(pattern, '');
    const found = rest !== text;
    text = rest.trim();
    return found;
  };
  if (take(/(?<=[\d.)\]]) ?(?:cr|credit)\.?$/i)) negative = money = true;
  if (/^\(.*\)$/.test(text)) {
    text = text.slice(1, -1).trim();
    negative = true;
    money = true;
  }
  if (take(/^(?:usd|us\$|cad|ca\$|c\$|eur|gbp|aud) ?|(?<=\d) ?(?:usd|cad|eur|gbp|aud)$/i)) money = true;
  if (take(/^- ?(?=[$\d.€£])/)) negative = true;
  if (take(/^(?:us|ca|c)?[$€£] ?|^S(?=\d{1,3}(?:,\d{3})*\.\d{2}$)/)) money = true;
  if (take(/^- ?(?=[\d.])/)) negative = true;
  if (take(/(?<=\d) ?-$/)) negative = money = true;
  if (!text || !/\d/.test(text)) return null;

  let repaired = false;
  let parts = NUMBER.exec(text);
  if (!parts) {
    // 1.234.50 or 1,234,50: the last two digits are cents, the other marks are commas.
    const odd = /^(\d{1,3}(?:[.,]\d{3})+)[.,](\d{2})$/.exec(text.replace(/([.,]) (?=\d)/g, '$1')) ?? /^(\d{1,3}) ?(?:[.,] ?)(\d{3}[.,]\d{2})$/.exec(text);
    if (!odd) return null;
    const joined = odd[2]!.length > 2 ? `${odd[1]}${odd[2]!.replace(',', '.')}` : `${odd[1]!.replace(/[.,]/g, '')}.${odd[2]}`;
    parts = NUMBER.exec(joined);
    if (!parts) return null;
    repaired = true;
  }
  const whole = (parts[1] ?? '0').replaceAll(',', '').replace(/^0+(?=\d)/, '');
  const fraction = parts[2] ?? '';
  if (whole.length > 11) return null;
  const size = Math.round(Number(`${whole}.${fraction || '0'}`) * UNITS);
  const sign = negative && size !== 0 ? '-' : '';
  return { units: negative ? -size : size, text: `${sign}${whole}${fraction ? `.${fraction}` : ''}`, decimals: fraction.length, money, repaired };
}

/** Two decimals, as the product stores money. */
export const moneyText = (units: number) => {
  const cents = Math.round(Math.abs(units) / CENT);
  return `${units < 0 && cents ? '-' : ''}${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
};

/** A quantity without needless zeros: 23.00 is 23. */
export const plainNumber = (amount: Amount) => (amount.decimals ? amount.text.replace(/\.?0+$/, '') : amount.text);

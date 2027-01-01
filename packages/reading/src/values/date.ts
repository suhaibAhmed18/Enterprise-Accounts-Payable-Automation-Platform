export interface FoundDate {
  /** YYYY-MM-DD */
  value: string;
  /** False when the order of day and month had to be guessed or the year is odd. */
  sure: boolean;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NAMES = /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;
const WEEKDAY = /^(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?[.,]*\s+/i;

const monthOf = (name: string) => (NAMES.test(name) ? MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1 : 0);

function build(year: number, month: number, day: number, sure = true): FoundDate | null {
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2099) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1) return null;
  const now = new Date().getUTCFullYear();
  return { value: date.toISOString().slice(0, 10), sure: sure && year >= now - 12 && year <= now + 2 };
}

/** Reads a whole text as one date, month first as in the US. */
export function parseDate(source: string): FoundDate | null {
  const text = source.trim().replace(WEEKDAY, '').replace(/[\u2212\u2013\u2014]/g, '-').replace(/[.,;:]+$/, '');
  let m = /^(\d{1,2}) ?([/.-]) ?(\d{1,2}) ?\2 ?(\d{4}|\d{2})$/.exec(text);
  if (m) {
    const [first, second, year] = [Number(m[1]), Number(m[3]), Number(m[4])];
    // 10-24-0017 is a number and no date.
    if (m[4]!.length === 4 && year < 1900) return null;
    return first > 12 && second <= 12 ? build(year, second, first, false) : build(year, first, second);
  }
  m = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(text);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^([a-z]+)\.?[ -]*(\d{1,2})(?:st|nd|rd|th)?[ ,.-]+(\d{4}|'?\d{2})$/i.exec(text);
  if (m) return build(Number(m[3]!.replace("'", '')), monthOf(m[1]!), Number(m[2]));
  m = /^(\d{1,2})(?:st|nd|rd|th)?[ .-]*(?:of )?([a-z]+)[ .,-]*(\d{4}|'?\d{2})$/i.exec(text);
  if (m) return build(Number(m[3]!.replace("'", '')), monthOf(m[2]!), Number(m[1]));
  return null;
}

/** Finds a date at the start of a list of words and says how many of them it takes. */
export function dateAtStart(words: string[]): (FoundDate & { count: number }) | null {
  for (let count = Math.min(words.length, 5); count > 0; count--) {
    const found = parseDate(words.slice(0, count).join(' '));
    if (found) return { ...found, count };
  }
  // "12/22/2 025", as scans sometimes come apart.
  for (const count of [2, 3]) {
    const joined = words.slice(0, count).join('');
    const found = words.length >= count && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(joined) ? parseDate(joined) : null;
    if (found) return { ...found, count };
  }
  return null;
}

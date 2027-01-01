// A day is kept as text, "2027-02-01", so that no time zone can move it to the day before.

export type Day = string;

const two = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date): Day => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export const toDate = (day: Day): Date => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** How a day looks in a field, month first: 02/01/2027. */
export const showDay = (day: Day): string => {
  const [y, m, d] = day.split('-');
  return `${m}/${d}/${y}`;
};

/** How a day looks in a sentence: Feb 1, 2027. */
export const sayDay = (day: Day): string =>
  toDate(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Reads what people type: 2/1/2027, 2-1-27, 2.1.2027 and 02012027. Returns null when it is not a day that exists. */
export function readDay(text: string): Day | null {
  const t = text.trim();
  const parts = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4}|\d{2})$/.exec(t) ?? /^(\d{2})(\d{2})(\d{4}|\d{2})$/.exec(t);
  if (!parts) return null;
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const y = parts[3].length === 2 ? 2000 + Number(parts[3]) : Number(parts[3]);
  const date = new Date(y, m - 1, d);
  // February 30 would quietly become March 2.
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? toDay(date) : null;
}

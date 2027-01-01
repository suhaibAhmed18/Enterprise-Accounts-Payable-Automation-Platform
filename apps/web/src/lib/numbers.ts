/** "$1,250.00" as people type it becomes "1250.00". Amounts stay text, because numbers in a browser lose cents. */
export const plain = (t: string): string => t.replace(/[$,\s]/g, '');
export const isNumber = (t: string): boolean => /^-?\d+(\.\d+)?$/.test(plain(t));
/** "250.00000" comes back from the server as it was kept. */
export const tidy = (t: string | null): string => (t === null ? '' : t.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''));
/** The same for a price, which keeps its cents: "46.90000" becomes "46.90". */
export const price = (t: string | null): string => {
  const [whole, rest = ''] = tidy(t).split('.');
  return whole ? `${whole}.${rest.padEnd(2, '0')}` : '';
};

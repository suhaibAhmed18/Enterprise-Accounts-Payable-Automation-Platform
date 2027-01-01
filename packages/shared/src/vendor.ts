/**
 * Who sells Apex AP. Everything in square brackets is a blank that the seller fills in, and nothing else in the program names them.
 * `node scripts/ready-to-sell.mjs` lists what is still empty, here and in docs/legal. Until then, the website leaves these lines out.
 */
export const VENDOR = {
  name: '[Your company name]',
  kind: '[Kind of company and the state where it is registered]',
  address: '[Street, city, state and ZIP code]',
  email: '[Email address for customers]',
  /** Where somebody reports a hole in the software. */
  security: '[Email address for security reports]',
};

/** The value, or null while it is a blank. */
export const filledIn = (value: string): string | null => (/^\s*(\[.*\])?\s*$/.test(value) ? null : value);

import { createHmac, randomBytes, randomInt } from 'node:crypto';

// Time-based codes as every authenticator app makes them (RFC 6238): SHA-1, six digits, 30 seconds.
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export const newSecret = (): string => Array.from(randomBytes(32), (b) => LETTERS[b % 32]).join('');

function bytes(secret: string): Buffer {
  let bits = '';
  for (const c of secret) bits += LETTERS.indexOf(c).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
}

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', bytes(secret)).update(counter).digest();
  const at = h[19]! & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const stepNow = (now = Date.now()) => Math.floor(now / 1000 / STEP);

/** The time step that fits, at most one before or after now, because clocks differ. Null when none fits. */
export function matchingStep(secret: string, code: string, now = Date.now()): number | null {
  const current = stepNow(now);
  return [current, current - 1, current + 1].find((s) => codeAt(secret, s) === code) ?? null;
}

export const setupLink = (secret: string, email: string, issuer: string): string =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;

// Without letters and digits that look alike.
const CLEAR = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const recoveryCodes = (): string[] => Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => CLEAR[randomInt(CLEAR.length)]).join(''));

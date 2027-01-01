// The shapes of what the website and other systems send. The API refuses everything else.
import { z } from 'zod';

// Zod is faster when it may write code while it runs. Our website forbids that to everybody, so in a browser it must not even try.
// This has to stand before the first shape, because that is when Zod finds out.
if ('document' in globalThis) z.config({ jitless: true });

export const id = z.uuid('This is not a valid id.');
export const text = (name: string, max = 200) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${name}.`)
    .max(max, `Use at most ${max} characters.`)
    // Invisible control characters can hide what a name really is.
    .refine((t) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(t), 'Remove the invisible characters.');
export const optional = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((t) => t || null)
    .nullish()
    .transform((t) => t ?? null);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter an email address like name@company.com.'));
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date.')
  .refine((t) => {
    const d = new Date(`${t}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(t);
  }, 'This day does not exist.');
/** An amount as text, so that nothing is lost on the way. */
export const amount = z.string().trim().regex(/^-?\d{1,13}(\.\d{1,2})?$/, 'Enter an amount like 1250.00.');
export const price = z.string().trim().regex(/^-?\d{1,13}(\.\d{1,5})?$/, 'Enter a price like 46.50.');
export const quantity = z.string().trim().regex(/^-?\d{1,11}(\.\d{1,5})?$/, 'Enter a quantity like 250.');
export const percent = z.string().trim().regex(/^\d{1,2}(\.\d{1,4})?$/, 'Enter a percentage like 6 or 8.25.').refine((v) => Number(v) <= 99, 'Enter a percentage up to 99.');
/** A limit. Below zero it would mean nothing. */
export const limit = z.string().trim().regex(/^\d{1,13}(\.\d{1,2})?$/, 'Enter an amount like 5000.00.');
export const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a code of three letters, like USD.');
export const usState = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Use the two letters of the state, like MI.');
export const page = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  size: z.coerce.number().int().min(1).max(200).default(50),
});
export const flag = z.enum(['true', 'false']).transform((v) => v === 'true');

export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  size: number;
}

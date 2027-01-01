/** Something a person can fix. Everything else is a fault and only leaves a number behind. */
export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export const invalid = (message: string, fields?: Record<string, string>) => new Problem(422, 'invalid', message, fields);
/** One field is wrong. */
export const wrong = (field: string, message: string) => new Problem(422, 'invalid', message, { [field]: message });
export const notFound = (what = 'This page') => new Problem(404, 'not_found', `${what} does not exist, or you may not see it.`);
export const forbidden = (message = 'You may not do this.') => new Problem(403, 'forbidden', message);
export const conflict = (message: string) => new Problem(409, 'conflict', message);
export const changedMeanwhile = () => new Problem(409, 'changed', 'Somebody else changed this in the meantime. Load the page again to see the newest version.');
export const signInFirst = () => new Problem(401, 'sign_in', 'Sign in to continue.');
export const tooMany = (message: string, seconds: number) => new Problem(429, 'too_many', message, undefined, seconds);

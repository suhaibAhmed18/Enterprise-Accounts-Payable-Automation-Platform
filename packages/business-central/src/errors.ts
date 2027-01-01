export type BcErrorCode =
  | 'sign_in'
  | 'no_access'
  | 'not_found'
  | 'closed_period'
  | 'duplicate'
  | 'vendor_blocked'
  | 'total_differs'
  | 'account'
  | 'rejected'
  | 'busy'
  | 'unreachable';

/**
 * Why an invoice has to be looked at again before deciding anything. `unclear`: a request may have done its work
 * although we got no proper answer. `overtaken`: the request did nothing, because somebody else was faster.
 */
export type LookAgain = 'unclear' | 'overtaken';

interface More {
  retry?: boolean;
  details?: Record<string, string>;
  lookAgain?: LookAgain;
  notTaken?: boolean;
  waitMs?: number;
}

/** The message is written for the person who has to act on it. `retry` says whether the same call can work later. */
export class BcError extends Error {
  readonly code: BcErrorCode;
  readonly retry: boolean;
  readonly details?: Record<string, string>;
  /** @internal */
  readonly lookAgain?: LookAgain;
  /** Turned away before any work was done, so even a write can be repeated. @internal */
  readonly notTaken: boolean;
  /** How long Business Central asked us to wait. @internal */
  readonly waitMs?: number;

  constructor(code: BcErrorCode, message: string, more: More = {}) {
    super(message);
    this.name = 'BcError';
    this.code = code;
    this.retry = more.retry ?? (code === 'busy' || code === 'unreachable');
    if (more.details) this.details = more.details;
    if (more.lookAgain) this.lookAgain = more.lookAgain;
    this.notTaken = more.notTaken ?? false;
    if (more.waitMs !== undefined) this.waitMs = more.waitMs;
  }
}

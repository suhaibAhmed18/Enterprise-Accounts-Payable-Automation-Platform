export type ReadingErrorCode = 'damaged' | 'locked' | 'too_many_pages' | 'too_large' | 'timeout' | 'unsupported';

/** The file could not be read at all. The message is written for the person who sent it in. */
export class ReadingError extends Error {
  readonly code: ReadingErrorCode;

  constructor(code: ReadingErrorCode, message: string) {
    super(message);
    this.name = 'ReadingError';
    this.code = code;
  }
}

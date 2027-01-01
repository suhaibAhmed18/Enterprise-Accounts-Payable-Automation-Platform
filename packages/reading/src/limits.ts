/** What one reading may cost. Every limit ends in a ReadingError, never in a stuck server. */
export const limits = {
  fileBytes: 60 * 1024 * 1024,
  pages: 50,
  timeoutMs: 120_000,
  /** Pixels of one image in the file, before it is decoded. About 400 dpi on a tabloid page. */
  imagePixels: 60_000_000,
  /** Pixels of a page while it is being recognized. */
  workPixels: 12_000_000,
  /** Pixels of a page that is only shown. About 260 dpi on a letter page. */
  showPixels: 6_000_000,
  showTimeoutMs: 60_000,
  /** Words on all pages together. */
  words: 60_000,
  heapMb: 768,
  /** How much the whole process may grow while one file is read. */
  growthMb: 1800,
} as const;

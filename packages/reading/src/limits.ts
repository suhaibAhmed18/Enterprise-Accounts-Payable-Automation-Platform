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
  showTimeoutMs: 30_000,
  /** Less than for reading, because this happens in the program that answers everybody. */
  showGrowthMb: 700,
  /** What one page of a TIFF may unpack to. A color page at 600 dpi has about 100 MB. */
  tiffBytes: 220 * 1024 * 1024,
  /** Numbers in all lists of a TIFF together. Fifty pages with one strip for each row have about 350,000. */
  tiffNumbers: 2_000_000,
  /** Words on all pages together. */
  words: 60_000,
  heapMb: 768,
  /** How much the whole process may grow while one file is read. */
  growthMb: 1800,
} as const;

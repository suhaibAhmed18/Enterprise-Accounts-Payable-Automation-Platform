import type { LayoutHints, Reading as Read } from '@apex/reading';
import type { Reader } from './reading.js';

/** Loaded when the first invoice arrives, because most processes that start this program never read one. */
const engine = () => import('@apex/reading');
let loaded: Awaited<ReturnType<typeof engine>> | undefined;

/** Reads on this server. Nothing leaves it. */
export const localReader: Reader = {
  async read(bytes, type, options) {
    loaded ??= await engine();
    return loaded.readInvoice(bytes, type, { hints: (options.hints as LayoutHints | null) ?? undefined, ourNames: options.ourNames, timeoutMs: 180_000, maxPages: 50 });
  },
  async learn(reading, corrected, before) {
    loaded ??= await engine();
    return loaded.learn(reading as unknown as Read, corrected, before as LayoutHints | undefined);
  },
};

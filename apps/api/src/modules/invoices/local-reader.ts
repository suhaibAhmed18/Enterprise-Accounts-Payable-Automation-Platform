import type { Reader } from './reading.js';

const engine = () => import('@apex/reading' as string) as Promise<{ readInvoice: (bytes: Uint8Array, type: string, options: object) => ReturnType<Reader['read']>; learn: Reader['learn'] }>;
let loaded: Awaited<ReturnType<typeof engine>> | undefined;

/** Reads on this server. Nothing leaves it. */
export const localReader: Reader = {
  async read(bytes, type, options) {
    loaded ??= await engine();
    return loaded.readInvoice(bytes, type, { hints: options.hints ?? undefined, ourNames: options.ourNames, timeoutMs: 180_000, maxPages: 60 });
  },
  learn(reading, corrected, before) {
    if (!loaded) throw new Error('Nothing was read yet.');
    return loaded.learn(reading, corrected, before);
  },
};

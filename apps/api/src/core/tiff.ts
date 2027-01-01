/** Scanners send TIFF, which no browser can show. Filled in by the reading engine, which has to open them anyway. */
export async function tiffPages(_bytes: Buffer): Promise<Uint8Array[]> {
  throw new Error('not ready');
}

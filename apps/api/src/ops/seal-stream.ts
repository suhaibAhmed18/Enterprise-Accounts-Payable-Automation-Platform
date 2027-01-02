import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

// A backup can be larger than the memory, so it is encrypted in pieces of one megabyte with AES-256-GCM. Every piece is numbered
// and the last one is marked, so that pieces that are missing, swapped or cut off are noticed.
const MAGIC = Buffer.from('APEXBK1\0');
const PIECE = 1024 * 1024;
const fingerprint = (master: string) => createHash('sha256').update('apex key').update(Buffer.from(master, 'base64')).digest().subarray(0, 4);
/** Whether something was sealed with this key, by its first bytes. */
export const sealedWith = (head: Uint8Array, master: string): boolean => head.length >= 12 && fingerprint(master).equals(head.subarray(8, 12));
const keyFor = (master: string, salt: Buffer, purpose = 'backup') => Buffer.from(hkdfSync('sha256', Buffer.from(master, 'base64'), salt, `apex-ap ${purpose}`, 32));
const nonce = (n: number, last: boolean) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 7); b[11] = last ? 1 : 0; return b; };

export async function* seal(source: AsyncIterable<Uint8Array>, master: string): AsyncGenerator<Buffer> {
  const salt = randomBytes(16);
  const key = keyFor(master, salt);
  yield Buffer.concat([MAGIC, fingerprint(master), salt]);
  let waiting: Buffer[] = [];
  let size = 0;
  let n = 0;
  const piece = (data: Buffer, last: boolean) => {
    const c = createCipheriv('aes-256-gcm', key, nonce(n, last));
    n += 1;
    const body = Buffer.concat([c.update(data), c.final()]);
    const head = Buffer.alloc(5);
    head.writeUInt32BE(body.length, 0);
    head[4] = last ? 1 : 0;
    return Buffer.concat([head, c.getAuthTag(), body]);
  };
  for await (const chunk of source) {
    waiting.push(Buffer.from(chunk));
    size += chunk.length;
    while (size > PIECE) {
      const all = Buffer.concat(waiting);
      yield piece(all.subarray(0, PIECE), false);
      waiting = [all.subarray(PIECE)];
      size = all.length - PIECE;
    }
  }
  yield piece(Buffer.concat(waiting), true);
}

export async function* open(source: AsyncIterable<Uint8Array>, masters: (string | undefined)[]): AsyncGenerator<Buffer> {
  let rest = Buffer.alloc(0);
  let key: Buffer | undefined;
  let n = 0;
  let ended = false;
  for await (const chunk of source) {
    rest = Buffer.concat([rest, chunk]);
    if (!key) {
      if (rest.length < 28) continue;
      if (!rest.subarray(0, 8).equals(MAGIC)) throw new Error('This is not a backup of Apex AP.');
      const master = masters.find((m) => m && fingerprint(m).equals(rest.subarray(8, 12)));
      if (!master) throw new Error('This backup was made with another MASTER_KEY. Set the key that was used at that time.');
      key = keyFor(master, rest.subarray(12, 28));
      rest = rest.subarray(28);
    }
    while (rest.length >= 21 && rest.length >= 21 + rest.readUInt32BE(0)) {
      if (ended) throw new Error('This backup is damaged: something follows after its end.');
      const length = rest.readUInt32BE(0);
      const last = rest[4] === 1;
      const d = createDecipheriv('aes-256-gcm', key, nonce(n, last)).setAuthTag(rest.subarray(5, 21));
      n += 1;
      let plain: Buffer;
      try { plain = Buffer.concat([d.update(rest.subarray(21, 21 + length)), d.final()]); } catch { throw new Error('This backup is damaged or was changed.'); }
      rest = rest.subarray(21 + length);
      ended = last;
      yield plain;
    }
  }
  if (!ended || rest.length) throw new Error('This backup is not complete.');
}

/** Signs the description of a backup, so that nobody can slip in another one. */
export const sign = (text: string, master: string): string => createHmac('sha256', keyFor(master, Buffer.alloc(16), 'backup description')).update(text).digest('hex');
export const signed = (text: string, signature: string, masters: (string | undefined)[]): boolean =>
  masters.some((m) => m && /^[0-9a-f]{64}$/.test(signature) && timingSafeEqual(Buffer.from(sign(text, m), 'hex'), Buffer.from(signature, 'hex')));

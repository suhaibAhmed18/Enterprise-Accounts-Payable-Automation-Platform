import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { AwsClient } from 'aws4fetch';
import type { Config } from './config.js';
import { lockFile, newToken, sha256, unlockFile, Vault } from './crypto.js';
import type { Trx } from './db.js';
import { Problem } from './problem.js';
import { CONFIG, LOG, type Log } from './tokens.js';

export const TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/tiff': 'tiff' } as const;
export type FileType = keyof typeof TYPES;

/** Judges a file by what is inside. The name and the browser can say anything. */
export function typeOf(bytes: Uint8Array): FileType | null {
  const hex = Buffer.from(bytes.subarray(0, 8)).toString('hex');
  if (hex.startsWith('89504e470d0a1a0a')) return 'image/png';
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('49492a00') || hex.startsWith('4d4d002a')) return 'image/tiff';
  // Some programs write a few bytes in front of the header.
  return Buffer.from(bytes.subarray(0, 1024)).includes('%PDF-') ? 'application/pdf' : null;
}
/**
 * For words that strangers chose: one line, and nothing that hides what it really says. PostgreSQL refuses a zero character or half
 * of an emoji with everything that comes along, and a line break would let somebody write their own paragraph into our mails.
 */
export const oneLine = (text: string): string => text.replace(/[\u0000-\u0008\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').toWellFormed();
/** Takes zero characters and halves of emoji out of everything in a request. They turn up by accident in pasted text, and on purpose in attacks. */
export function readable<T>(given: T, deep = 0): T {
  // Nothing that we ask for is nested like this, and going down without an end uses up the memory for it.
  if (deep > 40) throw new Problem(400, 'invalid', 'This request is nested too deeply.');
  if (typeof given === 'string') return given.replaceAll('\u0000', '').toWellFormed() as T;
  if (Array.isArray(given)) return given.map((v) => readable(v, deep + 1)) as T;
  // Only plain objects, and the ones without a prototype that hold the query of an address. Files and streams stay as they are.
  const parent: unknown = given && typeof given === 'object' ? Object.getPrototypeOf(given) : undefined;
  if (parent === null || (parent && Object.getPrototypeOf(parent) === null)) return Object.fromEntries(Object.entries(given as object).map(([k, v]) => [readable(k), readable(v, deep + 1)])) as T;
  return given;
}
/** Keeps what people recognize, and nothing that could be a path or a trick. */
export const cleanName = (name: string): string => oneLine(name).normalize('NFC').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim().slice(-150).toWellFormed() || 'invoice';

/** Where a file lies, its own key, sealed, and what it has to be. */
export interface Kept { place: string; key: Uint8Array | null; sha256: Uint8Array }
const sealFor = (place: string) => `file ${place}`;

/** In a folder of this server, or in a bucket of any S3-compatible storage. Each file is encrypted before it gets there. */
@Injectable()
export class FileStore {
  readonly #s3: AwsClient | null;
  readonly #vault: Vault;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(LOG) private readonly log: Log,
  ) {
    this.#vault = new Vault(config);
    this.#s3 = config.S3_BUCKET ? new AwsClient({ accessKeyId: config.S3_ACCESS_KEY ?? '', secretAccessKey: config.S3_SECRET_KEY ?? '', region: config.S3_REGION, service: 's3', retries: 3 }) : null;
  }
  private url(place: string) {
    const host = this.config.S3_ENDPOINT?.replace(/\/+$/, '') ?? `https://s3.${this.config.S3_REGION}.amazonaws.com`;
    return `${host}/${this.config.S3_BUCKET}/${place}`;
  }
  private at(place: string) {
    return path.join(this.config.FILES_DIR!, ...place.split('/'));
  }

  /** A new key for a file at this place, sealed. */
  newKey(place: string): Buffer {
    return this.#vault.seal(newToken(), sealFor(place));
  }
  private keyOf({ place, key }: Omit<Kept, 'sha256'>): string | null {
    return key && this.#vault.open(key, sealFor(place));
  }

  async put(kept: Omit<Kept, 'sha256'>, plain: Uint8Array): Promise<void> {
    const { place } = kept;
    const key = this.keyOf(kept);
    const bytes = key ? lockFile(plain, key) : plain;
    if (this.#s3) {
      const res = await this.#s3.fetch(this.url(place), { method: 'PUT', body: bytes as Uint8Array<ArrayBuffer>, headers: { 'content-type': 'application/octet-stream' } });
      if (!res.ok) throw new Error(`The file storage answered ${res.status}`);
      return;
    }
    const file = this.at(place);
    await mkdir(path.dirname(file), { recursive: true });
    // First under another name, so that a crash never leaves half a file where a whole one is expected.
    await writeFile(`${file}.part`, bytes, { flush: true });
    await rename(`${file}.part`, file);
  }
  async get(kept: Kept): Promise<Buffer> {
    const key = this.keyOf(kept);
    const bytes = await this.raw(kept.place);
    const plain = key ? unlockFile(bytes, key) : bytes;
    if (!sha256(plain).equals(kept.sha256)) throw new Error(`The file ${kept.place} is damaged in the storage. It is not what was uploaded. Restore it from an earlier backup.`);
    return plain;
  }
  private async raw(place: string): Promise<Buffer> {
    if (!this.#s3) return readFile(this.at(place));
    const res = await this.#s3.fetch(this.url(place));
    if (!res.ok) throw new Error(`The file storage answered ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  async remove(place: string): Promise<void> {
    if (!this.#s3) return rm(this.at(place), { force: true });
    const res = await this.#s3.fetch(this.url(place), { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`The file storage answered ${res.status}`);
  }

  /** Checks, scans and keeps a file, and writes it down. */
  async add(trx: Trx, name: string, bytes: Uint8Array, by: string | null): Promise<{ id: string; type: FileType; sha: Buffer }> {
    const type = typeOf(bytes);
    if (!bytes.length) throw new Problem(422, 'file', `${cleanName(name)} is empty.`);
    if (!type) throw new Problem(422, 'file', `${cleanName(name)} is not a PDF, PNG, JPG or TIFF file, whatever its name says.`);
    if (bytes.length > this.config.MAX_FILE_MB * 1024 * 1024) throw new Problem(422, 'file', `${cleanName(name)} is larger than ${this.config.MAX_FILE_MB} MB.`);
    const scan = await this.scan(bytes);
    if (scan === 'infected') throw new Problem(422, 'file', `${cleanName(name)} contains a virus and was not kept.`);
    const sha = sha256(bytes);
    const now = new Date();
    const place = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${newToken()}.${TYPES[type]}`;
    const key = this.newKey(place);
    await this.put({ place, key }, bytes);
    const { id } = await trx.insertInto('files').values({ name: cleanName(name), type, size: bytes.length, sha256: sha, place, key, scan, createdBy: by }).returning('id').executeTakeFirstOrThrow();
    return { id, type, sha };
  }

  /** Asks ClamAV, when one is configured. Without an answer the file is refused, not waved through. */
  private async scan(bytes: Uint8Array): Promise<'clean' | 'infected' | 'skipped'> {
    const { CLAMAV_HOST: host, CLAMAV_PORT: port } = this.config;
    if (!host) return 'skipped';
    const answer = await new Promise<string>((resolve, reject) => {
      const socket = connect({ host, port });
      let text = '';
      socket.setTimeout(60_000, () => socket.destroy(new Error('no answer')));
      socket.on('connect', () => {
        socket.write('zINSTREAM\0');
        for (let i = 0; i < bytes.length; i += 65_536) {
          const part = bytes.subarray(i, i + 65_536);
          const size = Buffer.alloc(4);
          size.writeUInt32BE(part.length);
          socket.write(size);
          socket.write(part);
        }
        socket.write(Buffer.alloc(4));
      });
      socket.on('data', (d) => { text += d; });
      socket.on('end', () => resolve(text));
      socket.on('error', reject);
    }).catch((err: Error) => {
      this.log.error({ err: err.message }, 'virus scanner');
      throw new Problem(503, 'scanner', 'Files cannot be checked for viruses right now. Try again in a few minutes.');
    });
    if (/\bOK\0?\s*$/.test(answer)) return 'clean';
    if (/FOUND/.test(answer)) return 'infected';
    this.log.error({ answer: answer.slice(0, 200) }, 'virus scanner');
    throw new Problem(503, 'scanner', 'This file could not be checked for viruses. Try again in a few minutes.');
  }
}

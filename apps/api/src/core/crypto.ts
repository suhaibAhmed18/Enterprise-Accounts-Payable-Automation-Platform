import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Config } from './config.js';

const derive = (master: string, purpose: string) => Buffer.from(hkdfSync('sha256', Buffer.from(master, 'base64'), 'apex-ap', purpose, 32));
export const nameOf = (master: string) => createHash('sha256').update('apex key').update(Buffer.from(master, 'base64')).digest().subarray(0, 4);

export const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest();
/** For links and sessions: 256 random bits. */
export const newToken = () => randomBytes(32).toString('base64url');
export const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && timingSafeEqual(a, b);

/** A whole file with its own key: first the nonce, then the proof, then the content. */
export function lockFile(plain: Uint8Array, key: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function unlockFile(locked: Buffer, key: string): Buffer {
  try {
    const d = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), locked.subarray(0, 12)).setAuthTag(locked.subarray(12, 28));
    return Buffer.concat([d.update(locked.subarray(28)), d.final()]);
  } catch {
    throw new Error('This file is damaged in the storage, or somebody changed it. Restore it from a backup.');
  }
}

/**
 * Encrypts secrets with AES-256-GCM. The context, such as "supplier-bank 0198...", is part of the seal, so a sealed value
 * that is copied to another row does not open there.
 */
@Injectable()
export class Vault {
  readonly #keys: { name: Buffer; seal: Buffer }[];
  readonly #mac: Buffer;
  readonly #sign: Buffer;

  constructor(config: Pick<Config, 'MASTER_KEY' | 'MASTER_KEY_OLD'>) {
    this.#keys = [config.MASTER_KEY, config.MASTER_KEY_OLD].filter((k) => k !== undefined).map((k) => ({ name: nameOf(k), seal: derive(k, 'seal') }));
    this.#mac = derive(config.MASTER_KEY, 'mac');
    this.#sign = derive(config.MASTER_KEY, 'audit');
  }

  seal(plain: string, context: string): Buffer {
    const { name, seal } = this.#keys[0]!;
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', seal, iv).setAAD(Buffer.from(context));
    const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return Buffer.concat([name, iv, c.getAuthTag(), body]);
  }

  open(sealed: Uint8Array, context: string): string {
    const b = Buffer.from(sealed);
    const key = this.#keys.find((k) => k.name.equals(b.subarray(0, 4)));
    if (!key) throw new Error('This secret was sealed with a key that is not configured. Check MASTER_KEY and MASTER_KEY_OLD.');
    const d = createDecipheriv('aes-256-gcm', key.seal, b.subarray(4, 16)).setAAD(Buffer.from(context)).setAuthTag(b.subarray(16, 32));
    return Buffer.concat([d.update(b.subarray(32)), d.final()]).toString('utf8');
  }

  /** Whether a value still has to be moved to the newest key. */
  isOld(sealed: Uint8Array): boolean {
    return !this.#keys[0]!.name.equals(Buffer.from(sealed).subarray(0, 4));
  }

  /** A fingerprint for comparing secrets without opening them. Useless without the key, unlike a plain hash of an account number. */
  mac(value: string, context: string): Buffer {
    return createHmac('sha256', this.#mac).update(context).update('\0').update(value).digest();
  }

  signAudit(seq: number, hash: Uint8Array): Buffer {
    return createHmac('sha256', this.#sign).update(`${seq}\0`).update(hash).digest();
  }
}

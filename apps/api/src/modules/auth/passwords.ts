import { Algorithm, hash, verify } from '@node-rs/argon2';
import { wrong } from '../../core/problem.js';

const COST = { algorithm: Algorithm.Argon2id, memoryCost: 47_104, timeCost: 1, parallelism: 1 };
export const hashPassword = (password: string) => hash(password, COST);

let decoy: Promise<string> | undefined;
/** Takes as long for an unknown address as for a known one, so nobody can find out who has an account. */
export async function checkPassword(stored: string | null, password: string): Promise<boolean> {
  decoy ??= hashPassword('nobody has this password');
  const fits = await verify(stored ?? (await decoy), password).catch(() => false);
  return stored !== null && fits;
}

const COMMON = ['password', 'passwort', '123456', 'qwerty', 'letmein', 'welcome', 'iloveyou', 'admin', 'abc123', 'apexap', 'invoice'];
/** Refuses what attackers try first. */
export function mustBeGood(password: string, about: { email: string; name: string }): void {
  const p = password.toLowerCase();
  const plain = p.replace(/[^a-z0-9]/g, '');
  const stripped = COMMON.reduce((rest, c) => rest.replaceAll(c, ''), plain).replace(/\d+/g, '');
  if (new Set(p).size < 5 || stripped.length < 4) throw wrong('password', 'This password is easy to guess. Four unrelated words make a good one.');
  const own = [about.email.split('@')[0]!, ...about.name.toLowerCase().split(/\s+/)].filter((w) => w.length > 3);
  if (own.some((w) => p.includes(w) && p.length - w.length < 8)) throw wrong('password', 'Leave your own name out of the password.');
}

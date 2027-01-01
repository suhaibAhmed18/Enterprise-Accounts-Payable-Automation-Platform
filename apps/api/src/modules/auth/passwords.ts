import { judgePassword } from '@apex/shared';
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

/** Refuses what attackers try first. */
export function mustBeGood(password: string, about: { email: string; name: string }): void {
  const { level, say } = judgePassword(password, about);
  if (level === 0) throw wrong('password', say);
}

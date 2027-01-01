import { Inject, Injectable } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { Config } from '../../core/config.js';
import { newToken, sha256 } from '../../core/crypto.js';
import type { Trx } from '../../core/db.js';
import { cookieName } from '../../core/guard.js';
import { CONFIG } from '../../core/tokens.js';

const DAYS = 7;

@Injectable()
export class Sessions {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  /** A new random token each time, also after the second step, so a token from before is worth nothing. */
  async open(trx: Trx, who: { userId: string; complete: boolean; with?: 'password' | 'oidc' | 'saml'; providerId?: string; expiresAt?: Date; confirmedAt?: Date; ip: string | null; agent?: string }): Promise<string> {
    const token = newToken();
    await trx
      .insertInto('sessions')
      .values({
        tokenHash: sha256(token),
        userId: who.userId,
        complete: who.complete,
        signedInWith: who.with ?? 'password',
        providerId: who.providerId ?? null,
        ...(who.confirmedAt ? { confirmedAt: who.confirmedAt } : {}),
        // Ten minutes are enough to type a code.
        expiresAt: who.expiresAt ?? new Date(Date.now() + (who.complete ? DAYS * 86_400_000 : 600_000)),
        ip: who.ip,
        agent: who.agent?.slice(0, 300) ?? null,
      })
      .execute();
    if (who.complete) await trx.updateTable('users').set({ lastSeenAt: new Date() }).where('id', '=', who.userId).execute();
    return token;
  }

  give(reply: FastifyReply, token: string): void {
    void reply.setCookie(cookieName(this.config.secure), token, { path: '/', httpOnly: true, secure: this.config.secure, sameSite: 'lax', maxAge: DAYS * 86_400 });
  }
  take(reply: FastifyReply): void {
    void reply.clearCookie(cookieName(this.config.secure), { path: '/', httpOnly: true, secure: this.config.secure, sameSite: 'lax' });
  }
}

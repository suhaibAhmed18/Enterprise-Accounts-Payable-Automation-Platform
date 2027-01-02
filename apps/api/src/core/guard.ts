import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Grant } from '@apex/shared';
import { sql } from 'kysely';
import { ACCESS, type AccessRule, type Need, type Req } from './access.js';
import { Actor } from './actor.js';
import type { Config } from './config.js';
import { sha256 } from './crypto.js';
import { Database } from './db.js';
import { KeyActor, type Scope } from './key-actor.js';
import { forbidden, Problem, signInFirst } from './problem.js';
import { CONFIG } from './tokens.js';

export const IDLE_HOURS = 12;
export const FRESH_MINUTES = 15;
export const cookieName = (secure: boolean) => (secure ? '__Host-apex' : 'apex');
/** The roles of the person in the table that the query calls `u`. */
export const grantsOfU = sql<Grant[]>`coalesce((select jsonb_agg(jsonb_build_object('role', g.role, 'companyId', g.company_id) order by g.role) from app.grants g where g.user_id = u.id), '[]')`;
/** What ADMIN_NETWORKS keeps inside: companies, people and their rights, connections, and settings. */
const ADMINISTRATION = new Set<Need>(['org.edit', 'people.edit', 'erp.edit', 'settings.edit']);
export function mustBeInside({ ip }: Actor, { ADMIN_NETWORKS: list }: Config): void {
  if (!list) return;
  // A server that listens to both kinds writes old addresses in the new way.
  const plain = (ip ?? '').replace(/^::ffff:(?=\d+\.)/i, '');
  if (!list.check(plain, plain.includes(':') ? 'ipv6' : 'ipv4')) throw new Problem(403, 'network', 'This can only be changed from inside the network of your company.');
}
export function mustBeFresh({ session }: Actor): void {
  if (!session || Date.now() - session.confirmedAt.getTime() > FRESH_MINUTES * 60_000) throw new Problem(403, 'confirm', 'Confirm that it is you to continue.');
}
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
/**
 * The only address that another website may post to. With SAML the page of the provider makes the browser bring the answer, so it
 * has neither our header nor our origin. That is safe here, and only here, because this address does not act for anybody: it
 * ignores cookies, takes one signed answer to a question that we asked ourselves, and signs nobody in. That happens one step
 * later, at an address of ours that wants to see the cookie of the browser that asked. The whole route is compared, not a part of it.
 */
const SAML_ANSWER = '/api/auth/sso/saml';

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS, [context.getHandler(), context.getClass()]);
    if (!rule) throw new Error(`No access rule on ${context.getClass().name}.${context.getHandler().name}`);
    const req = context.switchToHttp().getRequest<Req>();
    // No cookie is looked at here, so no other website can use one.
    if (rule.need === 'key') {
      req.actor = await this.key(req, rule.scope);
      return true;
    }

    // Other websites can make a browser send our cookie, but not this header, and not our origin.
    if (!SAFE.has(req.method) && !(req.method === 'POST' && req.routeOptions.url === SAML_ANSWER)) {
      const origin = req.headers.origin;
      if (req.headers['x-apex'] !== '1' || (origin && origin !== this.config.origin)) throw forbidden('This request did not come from Apex AP.');
    }

    const found = await this.session(req);
    if (found) req.actor = found.actor;
    if (rule.need === 'anyone') return true;
    if (!found) throw signInFirst();
    if (!found.actor.session!.complete) {
      if (rule.need === 'half') return true;
      throw new Problem(401, 'code', 'Enter the code from your authenticator app to continue.');
    }
    if (rule.need === 'half') return true;
    if (found.mustSetUpCodes && !rule.beforeCodes) throw new Problem(403, 'set_up_codes', 'Set up sign-in codes to continue.');
    if (rule.need !== 'person' && !found.actor.somewhere(rule.need)) throw forbidden();
    if (ADMINISTRATION.has(rule.need)) mustBeInside(found.actor, this.config);
    if (rule.fresh) mustBeFresh(found.actor);
    return true;
  }

  private async key(req: Req, scope: Scope | undefined): Promise<KeyActor> {
    const token = /^Bearer (apex_[\w-]{20,100})$/.exec(req.headers.authorization ?? '')?.[1];
    const row = token && (await this.db.k.selectFrom('apiKeys').selectAll().where('keyHash', '=', sha256(token)).executeTakeFirst());
    if (!row || row.revokedAt || (row.expiresAt && row.expiresAt < new Date())) throw new Problem(401, 'key', 'Send a valid key, as "Authorization: Bearer apex_...". A key can be expired or withdrawn.');
    if (!scope || !row.scopes.includes(scope)) throw new Problem(403, 'scope', `This key may not do this. It needs "${scope}".`);
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) await this.db.k.updateTable('apiKeys').set({ lastUsedAt: new Date() }).where('id', '=', row.id).execute();
    return new KeyActor(row.id, row.name, row.scopes as Scope[], row.companyIds, req.ip);
  }

  private async session(req: Req): Promise<{ actor: Actor; mustSetUpCodes: boolean } | null> {
    const token = req.cookies[cookieName(this.config.secure)];
    if (!token || token.length > 100) return null;
    const row = await this.db.k
      .selectFrom('sessions as s')
      .innerJoin('users as u', 'u.id', 's.userId')
      .select((eb) => [
        's.id', 's.complete', 's.confirmedAt', 's.seenAt', 's.signedInWith', 'u.id as userId', 'u.name', 'u.codesOnAt',
        eb.selectFrom('settings').select('codesRequired').as('codesRequired'),
        grantsOfU.as('grants'),
      ])
      .where('s.tokenHash', '=', sha256(token))
      .where('s.expiresAt', '>', new Date())
      .where('s.seenAt', '>', new Date(Date.now() - IDLE_HOURS * 3_600_000))
      .where('u.active', '=', true)
      .executeTakeFirst();
    if (!row) return null;
    if (Date.now() - row.seenAt.getTime() > 60_000) {
      const now = new Date();
      await this.db.k.updateTable('sessions').set({ seenAt: now }).where('id', '=', row.id).execute();
      await this.db.k.updateTable('users').set({ lastSeenAt: now }).where('id', '=', row.userId).execute();
    }
    return {
      actor: new Actor('person', row.userId, row.name, row.grants, req.ip, { id: row.id, complete: row.complete, confirmedAt: row.confirmedAt }),
      // A company sign-in brings its own second step.
      mustSetUpCodes: row.codesRequired === true && !row.codesOnAt && row.signedInWith === 'password',
    };
  }
}

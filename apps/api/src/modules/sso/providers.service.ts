import { X509Certificate } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { id as uuid, optional, ROLE_KEYS, text } from '@apex/shared';
import { z } from 'zod';
import type { Actor } from '../../core/actor.js';
import type { Config } from '../../core/config.js';
import { Vault } from '../../core/crypto.js';
import { changedMeanwhile, conflict, invalid, notFound, wrong } from '../../core/problem.js';
import { Reach } from '../../core/reach.js';
import { CONFIG } from '../../core/tokens.js';
import { changes, type Ctx, Work } from '../../core/work.js';
import { addresses, type EntraSettings, issuerOf, type OpenIdSettings, placeOf, type ProviderRow, providerSecret, type SamlSettings, type Settings, settingsOf } from './provider.js';
import { companySignInWorks } from './works.js';

const domain = z.string().trim().toLowerCase().transform((d) => d.replace(/^@/, '')).pipe(z.string().max(253).regex(/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, 'Enter domains like company.com.'));
const common = {
  name: text('a name', 60),
  domains: z.array(domain).min(1, 'Enter at least one domain.').max(50).transform((all) => [...new Set(all)]),
  addPeople: z.boolean().default(false),
  addRole: z.enum(ROLE_KEYS).nullish().transform((v) => v ?? null),
  addCompanyId: uuid.nullish().transform((v) => v ?? null),
  version: z.number().int().optional(),
};
/** Left out when it stays as it is. It is never sent back. */
const clientSecret = z.string().trim().min(8, 'Enter the whole client secret.').max(500).optional();
const address = z.string().trim().max(500).transform((v) => v.replace(/\/+$/, ''));
export const ProviderBody = z.discriminatedUnion('service', [
  z.object({ service: z.literal('entra'), ...common, tenantId: z.uuid('Copy the directory (tenant) ID from Microsoft Entra.'), clientId: z.uuid('Copy the application (client) ID from Microsoft Entra.'), clientSecret, loginUrl: address.nullish().transform((v) => v || null) }),
  // The end of this one stays as it is, because some providers have a slash there and mean it.
  z.object({ service: z.literal('openid'), ...common, issuer: z.string().trim().min(1, 'Enter the issuer address.').max(500), clientId: text('the client ID', 300), clientSecret }),
  z.object({ service: z.literal('saml'), ...common, entityId: text('the entity ID of the provider', 1000), signInUrl: z.string().trim().min(1, 'Enter the sign-in address.').max(1000), certificates: z.string().trim().min(1, 'Paste the signing certificate.').max(50_000), emailFrom: optional(300) }),
]);
type Body = z.output<typeof ProviderBody>;

/** One or several certificates, as text blocks or as plain base64 with an empty line in between. */
function readCertificates(given: string): string[] {
  const blocks = given.includes('-----BEGIN') ? (given.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g) ?? []) : given.split(/\n\s*\n/).map((b) => `-----BEGIN CERTIFICATE-----\n${b.replace(/\s+/g, '').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----`);
  if (!blocks.length || blocks.length > 10) throw wrong('certificates', 'Paste the certificate as the provider shows it, with the lines BEGIN CERTIFICATE and END CERTIFICATE.');
  return [...new Set(blocks.map((b) => {
    try {
      const cert = new X509Certificate(b);
      if (cert.publicKey.asymmetricKeyType === 'rsa' && cert.publicKey.asymmetricKeyDetails!.modulusLength! >= 2048) return cert.toString();
    } catch {
      throw wrong('certificates', 'This is not a certificate. Copy it again, from the first line to the last.');
    }
    throw wrong('certificates', 'This certificate has a weak key. The provider has to use RSA with at least 2048 bits.');
  }))];
}
const describe = (pem: string) => {
  const c = new X509Certificate(pem);
  return { fingerprint: c.fingerprint256, until: new Date(c.validTo) };
};
/** For the audit trail: what is set up, with the fingerprints of the certificates. */
const plain = (s: Settings) => ('certificates' in s ? { ...s, certificates: s.certificates.map((c) => describe(c).fingerprint) } : { ...s });

@Injectable()
export class ProvidersService {
  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
    private readonly reach: Reach,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Who signs everybody in could be everybody. So this takes somebody who looks after all companies. */
  private must(who: Actor) {
    who.must('settings.edit', null, 'Only an administrator of all companies can change how people sign in.');
  }

  async list(who: Actor) {
    this.must(who);
    const rows = await this.work.read.selectFrom('signInProviders as p')
      .select((e) => ['p.id', 'p.name', 'p.kind', 'p.settings', 'p.domains', 'p.active', 'p.addPeople', 'p.addRole', 'p.addCompanyId', 'p.testedAt', 'p.adminUsedAt', 'p.version', e.selectFrom('identities as i').select((c) => c.fn.countAll<number>().as('n')).whereRef('i.providerId', '=', 'p.id').as('people')])
      .orderBy('p.name').execute();
    return {
      addresses: addresses(this.config.APP_URL),
      providers: rows.map(({ settings, ...r }) => {
        const s = settings as unknown as Settings;
        return { ...r, settings: s, certificates: 'certificates' in s ? s.certificates.map(describe) : [] };
      }),
    };
  }

  /** Checks every address and brings the form into the shape that is kept. */
  private async settings(b: Body): Promise<Settings> {
    if (b.service === 'entra') {
      if (b.loginUrl) await this.reach.url(b.loginUrl, 'loginUrl');
      return { service: 'entra', tenantId: b.tenantId.toLowerCase(), clientId: b.clientId.toLowerCase(), loginUrl: b.loginUrl } satisfies EntraSettings;
    }
    if (b.service === 'openid') {
      await this.reach.url(b.issuer, 'issuer');
      const { hostname } = new URL(b.issuer);
      // With the rules for other providers nobody would get in, because Microsoft does not say that it checked an address.
      if (/(^|\.)(microsoftonline\.(com|us)|windows\.net|partner\.microsoftonline\.cn)$/.test(hostname)) throw wrong('issuer', 'This is Microsoft Entra ID. Choose it above, because it has rules of its own.');
      return { service: 'openid', issuer: b.issuer, clientId: b.clientId } satisfies OpenIdSettings;
    }
    await this.reach.url(b.signInUrl, 'signInUrl');
    return { entityId: b.entityId, signInUrl: b.signInUrl, certificates: readCertificates(b.certificates), emailFrom: b.emailFrom } satisfies SamlSettings;
  }

  async save(who: Actor, id: string | null, b: Body) {
    this.must(who);
    if (b.addPeople && (!b.addRole || b.addRole === 'admin')) throw wrong('addRole', b.addRole ? 'Nobody becomes an administrator by signing in. Choose another role.' : 'Choose the role that new people get.');
    const settings = await this.settings(b);
    const kind = b.service === 'saml' ? 'saml' : 'oidc';
    const secret = b.service === 'saml' ? undefined : b.clientSecret;
    const fields = { name: b.name, domains: b.domains, addPeople: b.addPeople, addRole: b.addPeople ? b.addRole : null, addCompanyId: b.addPeople ? b.addCompanyId : null };
    return this.work.run(who, async (ctx) => {
      const before = id ? await this.load(ctx, id) : undefined;
      if (before && before.kind !== kind) throw notFound('This provider');
      if (before && b.version !== undefined && b.version !== before.version) throw changedMeanwhile();
      const old = before && settingsOf<Settings>(before);
      const moved = !old || placeOf(old) !== placeOf(settings);
      if (old && issuerOf(old) !== issuerOf(settings)) {
        // The same id could mean somebody else at another provider.
        const linked = await ctx.trx.selectFrom('identities').select('id').where('providerId', '=', id!).limit(1).executeTakeFirst();
        if (linked) throw conflict('People already sign in with this provider. Add the other one as a new provider, and remove this one when everybody has moved.');
      }
      // Whoever points us at another server must know the secret, or that server would simply be told it.
      if (kind === 'oidc' && !secret && (!before?.secret || issuerOf(old!) !== issuerOf(settings))) throw wrong('clientSecret', 'Enter the client secret.');

      const rowId = before?.id ?? (await ctx.trx.selectNoFrom((e) => e.fn<string>('uuidv7', []).as('id')).executeTakeFirstOrThrow()).id;
      const values = {
        ...fields, settings: JSON.stringify(settings), ...(secret ? { secret: this.vault.seal(secret, providerSecret(rowId)) } : {}),
        ...(moved ? { active: false, testedAt: null, adminUsedAt: null } : {}),
      };
      if (before) await ctx.trx.updateTable('signInProviders').set({ ...values, version: before.version + 1 }).where('id', '=', rowId).execute();
      else await ctx.trx.insertInto('signInProviders').values({ id: rowId, kind, ...values }).execute();
      if (before?.active && moved) await this.stop(ctx, who, rowId);
      const now = { ...fields, ...plain(settings) };
      const diff = before ? { ...changes({ name: before.name, domains: before.domains, addPeople: before.addPeople, addRole: before.addRole, addCompanyId: before.addCompanyId, ...plain(old!) } as Record<string, unknown>, now), ...(secret ? { secret: ['old', 'new'] } : {}) } : now;
      ctx.audit({ action: before ? 'sign_in_provider.changed' : 'sign_in_provider.added', entity: 'sign_in_provider', entityId: rowId, label: b.name, data: diff });
      return { id: rowId, testAgain: moved };
    }).catch((err) => {
      const { code, constraint } = err as { code?: string; constraint?: string };
      if (code === '23505' && constraint === 'sign_in_providers_name') throw conflict('There is already a provider with this name.');
      if (code === '23503') throw invalid('The company you chose no longer exists.');
      throw err;
    });
  }

  private async load(ctx: Ctx, id: string): Promise<ProviderRow> {
    const p = await ctx.trx.selectFrom('signInProviders').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!p) throw notFound('This provider');
    return p;
  }
  /** Ends what was started with this provider, and makes sure that people still have a way in. */
  private async stop(ctx: Ctx, who: Actor, id: string): Promise<void> {
    const { passwordSignIn } = await ctx.trx.selectFrom('settings').select('passwordSignIn').forUpdate().executeTakeFirstOrThrow();
    if (!passwordSignIn && !(await companySignInWorks(ctx.trx))) throw conflict('Passwords are switched off, and nobody could sign in without this provider. Let people sign in with a password first.');
    // Everybody is out at once, except for the one who does this. Otherwise they would not see whether it worked.
    await ctx.trx.deleteFrom('sessions').where('providerId', '=', id).where('id', '<>', who.session?.id ?? id).execute();
  }

  async switch(who: Actor, id: string, active: boolean): Promise<void> {
    this.must(who);
    await this.work.run(who, async (ctx) => {
      const p = await this.load(ctx, id);
      if (p.active === active) return;
      if (active && !p.testedAt) throw conflict('Test it first. People are only sent to a provider that has worked once.');
      await ctx.trx.updateTable('signInProviders').set({ active }).where('id', '=', id).execute();
      if (!active) await this.stop(ctx, who, id);
      ctx.audit({ action: active ? 'sign_in_provider.switched_on' : 'sign_in_provider.switched_off', entity: 'sign_in_provider', entityId: id, label: p.name });
    });
  }

  async remove(who: Actor, id: string): Promise<void> {
    this.must(who);
    await this.work.run(who, async (ctx) => {
      const p = await this.load(ctx, id);
      if (who.session && (await ctx.trx.selectFrom('sessions').select('id').where('id', '=', who.session.id).where('providerId', '=', id).executeTakeFirst())) throw conflict('You signed in with this provider yourself. Sign in with your password, then remove it.');
      await ctx.trx.updateTable('signInProviders').set({ active: false }).where('id', '=', id).execute();
      await this.stop(ctx, who, id);
      await ctx.trx.deleteFrom('signInProviders').where('id', '=', id).execute();
      ctx.audit({ action: 'sign_in_provider.removed', entity: 'sign_in_provider', entityId: id, label: p.name });
    });
  }

  // ------------------------------------------------ who is connected
  async identities(who: Actor, userId: string) {
    this.must(who);
    return this.work.read.selectFrom('identities as i').innerJoin('signInProviders as p', 'p.id', 'i.providerId').select(['i.id', 'p.name as provider', 'i.address', 'i.createdAt', 'i.lastUsedAt']).where('i.userId', '=', userId).orderBy('p.name').execute();
  }
  /** For an account that was made again at the provider, or an address that belongs to somebody else now. */
  async disconnect(who: Actor, identityId: string): Promise<void> {
    this.must(who);
    await this.work.run(who, async (ctx) => {
      const gone = await ctx.trx.deleteFrom('identities').where('id', '=', identityId).returning(['userId', 'providerId', 'address', 'subject']).executeTakeFirst();
      if (!gone) throw notFound('This connection');
      await ctx.trx.deleteFrom('sessions').where('userId', '=', gone.userId).where('providerId', '=', gone.providerId).execute();
      const names = await ctx.trx.selectFrom('users').select('name').where('id', '=', gone.userId).executeTakeFirstOrThrow();
      const p = await ctx.trx.selectFrom('signInProviders').select('name').where('id', '=', gone.providerId).executeTakeFirstOrThrow();
      ctx.audit({ action: 'person.disconnected', entity: 'person', entityId: gone.userId, label: names.name, data: { provider: p.name, address: gone.address, subject: gone.subject } });
    });
  }
}

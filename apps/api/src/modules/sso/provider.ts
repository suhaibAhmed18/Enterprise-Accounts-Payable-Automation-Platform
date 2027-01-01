import type { Selectable } from 'kysely';
import type { SignInProviders } from '../../core/db-types.js';

export type ProviderRow = Selectable<SignInProviders>;
export type EntraSettings = { service: 'entra'; tenantId: string; clientId: string; loginUrl: string | null };
export type OpenIdSettings = { service: 'openid'; issuer: string; clientId: string };
export type SamlSettings = { entityId: string; signInUrl: string; certificates: string[]; emailFrom: string | null };
export type Settings = EntraSettings | OpenIdSettings | SamlSettings;

export const settingsOf = <T extends Settings>(p: Pick<ProviderRow, 'settings'>) => p.settings as unknown as T;

/** Who the provider is. Together with the subject this is the identity of a person. */
export const issuerOf = (s: Settings): string =>
  'entityId' in s ? s.entityId : s.service === 'entra' ? `${s.loginUrl ?? 'https://login.microsoftonline.com'}/${s.tenantId.toLowerCase()}/v2.0` : s.issuer;
/** The part of the setup that has to be tested again when it changes. New certificates and secrets replace old ones while everybody works. */
export const placeOf = (s: Settings): string => JSON.stringify([issuerOf(s), 'entityId' in s ? s.signInUrl : s.clientId]);

/** The addresses that a provider has to know. Fixed, so that they can be copied before anything is saved. */
export const addresses = (appUrl: string) => ({
  redirect: `${appUrl}/api/auth/sso/callback`,
  answer: `${appUrl}/api/auth/sso/saml`,
  metadata: `${appUrl}/api/auth/sso/metadata`,
});

export const providerSecret = (id: string) => `sign-in-provider ${id}`;
/** Clocks of two servers are never the same. */
export const SKEW_SECONDS = 120;

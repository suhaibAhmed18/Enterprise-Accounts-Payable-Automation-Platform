-- Signing in through the account that people already have at their company: OpenID Connect and SAML 2.0.

create table app.sign_in_providers (
  id uuid primary key default uuidv7(),
  name text not null,
  kind text not null check (kind in ('oidc', 'saml')),
  settings jsonb not null,
  -- The client secret, encrypted by the program. SAML has none.
  secret bytea,
  -- Only addresses in these domains may be matched to a person the first time.
  domains text[] not null check (cardinality(domains) between 1 and 50),
  active boolean not null default false,
  -- Whether people who are not here yet are added at their first sign-in. Nobody becomes an administrator that way.
  add_people boolean not null default false,
  add_role text check (add_role in ('clerk', 'lead', 'purchasing', 'approver', 'controller', 'auditor')),
  add_company_id uuid references app.companies on delete restrict,
  -- The last good test since the connection itself was changed.
  tested_at timestamptz,
  -- When an administrator of all companies last signed in this way. Passwords can only be switched off after that.
  admin_used_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  check (kind = 'saml' or secret is not null),
  check (not active or tested_at is not null),
  check (not add_people or add_role is not null)
);
create unique index sign_in_providers_name on app.sign_in_providers (lower(name));

-- Who somebody is over there. The address is only for people who read it: nobody is found by it a second time.
create table app.identities (
  id uuid primary key default uuidv7(),
  provider_id uuid not null references app.sign_in_providers on delete cascade,
  issuer text not null,
  subject text not null,
  user_id uuid not null references app.users on delete cascade,
  address text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint identities_subject unique (provider_id, issuer, subject),
  constraint identities_user unique (provider_id, user_id)
);
create index identities_user_id on app.identities (user_id);

alter table app.sessions
  add column provider_id uuid references app.sign_in_providers on delete cascade,
  add constraint sessions_provider check ((signed_in_with = 'password') = (provider_id is null));
create index sessions_provider_id on app.sessions (provider_id);

-- Somebody was sent to a provider and is not back yet. Ten minutes, one use.
create table app.sign_in_attempts (
  id uuid primary key,
  provider_id uuid not null references app.sign_in_providers on delete cascade,
  purpose text not null check (purpose in ('sign_in', 'confirm', 'test')),
  -- Only hashes of what the provider sends back and of the cookie in the browser that started.
  state_hash bytea not null unique,
  browser_hash bytea not null,
  -- Encrypted by the program: nonce and PKCE verifier, or the number of the SAML request.
  sealed bytea not null,
  next text not null default '/',
  user_id uuid references app.users on delete cascade,
  session_id uuid references app.sessions on delete cascade,
  -- sent: at the provider. answered: a SAML answer was good, the browser still has to show its cookie.
  -- done: used up. A test stays until its result was read.
  stage text not null default 'sent' check (stage in ('sent', 'answered', 'done')),
  -- What the provider said, encrypted by the program.
  answer bytea,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  check (purpose = 'sign_in' or (user_id is not null and session_id is not null))
);
create index sign_in_attempts_expires on app.sign_in_attempts (expires_at);

-- Every SAML assertion counts once. Kept until it would be too old anyway.
create table app.saml_assertions (
  key_hash bytea primary key,
  expires_at timestamptz not null
);

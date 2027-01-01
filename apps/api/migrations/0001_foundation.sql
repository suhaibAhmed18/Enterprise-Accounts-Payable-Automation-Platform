-- Companies, people, signing in, files, outgoing mail and the audit trail.
-- Two logins: apex_owner runs these files, apex_app is what the program uses. apex_app owns nothing.

create schema app;
grant usage on schema app to apex_app;
-- What later files create is usable by the program, unless they take it away again.
alter default privileges in schema app grant select, insert, update, delete on tables to apex_app;
alter default privileges in schema app grant usage on sequences to apex_app;

create table app.settings (
  one boolean primary key default true check (one),
  name text not null default 'Apex AP',
  time_zone text not null default 'America/New_York',
  codes_required boolean not null default false,
  password_sign_in boolean not null default true,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into app.settings default values;

create table app.companies (
  id uuid primary key default uuidv7(),
  name text not null,
  code text not null,
  legal_name text,
  street text,
  city text,
  state text,
  zip text,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  tax_rate numeric(7, 4) check (tax_rate between 0 and 99),
  price_tolerance numeric(7, 4) not null default 2 check (price_tolerance between 0 and 99),
  order_needed_above numeric(15, 2) check (order_needed_above >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index companies_code on app.companies (lower(code));
create unique index companies_name on app.companies (lower(name));

create table app.branches (
  id uuid primary key default uuidv7(),
  company_id uuid not null references app.companies on delete restrict,
  name text not null,
  city text,
  state text,
  tax_rate numeric(7, 4) check (tax_rate between 0 and 99),
  active boolean not null default true,
  unique (company_id, id)
);
create unique index branches_name on app.branches (company_id, lower(name));

create table app.users (
  id uuid primary key default uuidv7(),
  name text not null,
  email text not null check (email = lower(email)),
  title text,
  password_hash text,
  approval_limit numeric(15, 2) check (approval_limit >= 0),
  manager_id uuid references app.users on delete set null check (manager_id <> id),
  conflict_reason text,
  active boolean not null default true,
  -- Signing in with codes. The secret is encrypted by the program.
  codes_secret bytea,
  codes_on_at timestamptz,
  -- The time step of the last code that was accepted, so that no code works twice.
  codes_last_step bigint,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  check ((codes_on_at is null) or (codes_secret is not null))
);
create unique index users_email on app.users (email);

create table app.departments (
  id uuid primary key default uuidv7(),
  company_id uuid not null references app.companies on delete restrict,
  branch_id uuid,
  name text not null,
  code text,
  manager_id uuid references app.users on delete set null,
  active boolean not null default true,
  unique (company_id, id),
  foreign key (company_id, branch_id) references app.branches (company_id, id)
);
create unique index departments_name on app.departments (company_id, lower(name));

create table app.grants (
  user_id uuid not null references app.users on delete cascade,
  role text not null check (role in ('clerk', 'lead', 'purchasing', 'approver', 'controller', 'admin', 'auditor')),
  -- Null is every company, also those that come later.
  company_id uuid references app.companies on delete cascade,
  unique nulls not distinct (user_id, role, company_id)
);
create index grants_company on app.grants (company_id, role);

create table app.absences (
  id uuid primary key default uuidv7(),
  user_id uuid not null references app.users on delete cascade,
  first_day date not null,
  last_day date not null,
  stand_in_id uuid references app.users on delete set null check (stand_in_id <> user_id),
  created_at timestamptz not null default now(),
  check (first_day <= last_day)
);
create index absences_user on app.absences (user_id, last_day);

-- ------------------------------------------------ signing in
create table app.sessions (
  id uuid primary key default uuidv7(),
  -- Only the hash. Who reads the database cannot sign in with it.
  token_hash bytea not null unique,
  user_id uuid not null references app.users on delete cascade,
  signed_in_with text not null default 'password' check (signed_in_with in ('password', 'oidc', 'saml')),
  -- False between the password and the code. Such a session can do nothing else.
  complete boolean not null,
  confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip inet,
  agent text
);
create index sessions_user on app.sessions (user_id);

create table app.recovery_codes (
  user_id uuid not null references app.users on delete cascade,
  code_hash bytea not null,
  primary key (user_id, code_hash)
);

create table app.mail_tokens (
  token_hash bytea primary key,
  user_id uuid not null references app.users on delete cascade,
  purpose text not null check (purpose in ('invite', 'reset')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index mail_tokens_user on app.mail_tokens (user_id);

-- Wrong tries, per account and per address, to slow down guessing.
create table app.attempts (
  key text primary key,
  fails int not null default 0,
  last_at timestamptz not null default now(),
  blocked_until timestamptz
);

-- ------------------------------------------------ files and mail
create table app.files (
  id uuid primary key default uuidv7(),
  name text not null,
  type text not null,
  size bigint not null check (size >= 0),
  sha256 bytea not null,
  place text not null unique,
  scan text not null default 'skipped' check (scan in ('waiting', 'clean', 'infected', 'skipped')),
  created_by uuid references app.users on delete set null,
  created_at timestamptz not null default now()
);
create index files_sha on app.files (sha256);

create table app.mails (
  id uuid primary key default uuidv7(),
  to_address text not null,
  subject text not null,
  body text not null,
  state text not null default 'waiting' check (state in ('waiting', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

-- ------------------------------------------------ audit trail
create table app.audit_log (
  seq bigint primary key,
  at timestamptz not null,
  actor_kind text not null check (actor_kind in ('person', 'system', 'key')),
  actor_id uuid,
  actor_name text not null,
  action text not null,
  entity text not null,
  entity_id text,
  company_id uuid,
  label text,
  data jsonb not null default '{}',
  ip inet,
  prev bytea not null,
  hash bytea not null
);
create index audit_entity on app.audit_log (entity, entity_id, seq);
create index audit_company on app.audit_log (company_id, seq);
create index audit_actor on app.audit_log (actor_id, seq);

create table app.audit_head (
  one boolean primary key default true check (one),
  seq bigint not null,
  hash bytea not null
);
insert into app.audit_head (seq, hash) values (0, sha256('Apex AP audit trail'));

-- Once a day the newest entry is signed with a key that the database does not have.
create table app.audit_marks (
  seq bigint primary key,
  hash bytea not null,
  signature bytea not null,
  at timestamptz not null default now()
);

create function app.audit_text(e app.audit_log) returns text
language sql immutable set search_path = '' as $$
  select jsonb_build_array(
    e.seq, to_char(e.at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'), e.actor_kind, e.actor_id, e.actor_name,
    e.action, e.entity, e.entity_id, e.company_id, e.label, e.data, host(e.ip)
  )::text
$$;

-- Numbers and chains each entry. Runs with the rights of the owner, because the program may not touch the head.
create function app.audit_seal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  head app.audit_head;
begin
  select * into strict head from app.audit_head for update;
  new.seq := head.seq + 1;
  new.at := clock_timestamp();
  new.prev := head.hash;
  new.hash := sha256(head.hash || convert_to(app.audit_text(new), 'UTF8'));
  update app.audit_head set seq = new.seq, hash = new.hash;
  return new;
end $$;
create trigger audit_seal before insert on app.audit_log for each row execute function app.audit_seal();

create function app.audit_refuse() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit trail cannot be changed.' using errcode = 'insufficient_privilege';
end $$;
create trigger audit_no_change before update or delete on app.audit_log for each row execute function app.audit_refuse();
create trigger audit_no_truncate before truncate on app.audit_log for each statement execute function app.audit_refuse();
create trigger marks_no_change before update or delete on app.audit_marks for each row execute function app.audit_refuse();

-- The first entry from p_from on that does not fit, or nothing when everything fits.
create function app.audit_check(p_from bigint default 1) returns table (bad_seq bigint, problem text)
language plpgsql stable security definer set search_path = '' as $$
declare
  e app.audit_log;
  head app.audit_head;
  expected bytea;
  next_seq bigint := p_from;
begin
  select * into strict head from app.audit_head;
  if p_from = 1 then
    expected := sha256('Apex AP audit trail');
  else
    select hash into expected from app.audit_log where seq = p_from - 1;
  end if;
  for e in select * from app.audit_log where seq >= p_from and seq <= head.seq order by seq loop
    if e.seq <> next_seq then
      return query select next_seq, 'missing'::text; return;
    end if;
    if e.prev is distinct from expected or e.hash <> sha256(e.prev || convert_to(app.audit_text(e), 'UTF8')) then
      return query select e.seq, 'changed'::text; return;
    end if;
    expected := e.hash;
    next_seq := next_seq + 1;
  end loop;
  if next_seq <> head.seq + 1 or expected is distinct from head.hash then
    return query select next_seq, 'missing'::text;
  end if;
end $$;

revoke all on app.audit_log, app.audit_head, app.audit_marks from apex_app;
grant select, insert on app.audit_log, app.audit_marks to apex_app;
revoke execute on all functions in schema app from public;
grant execute on function app.audit_check(bigint) to apex_app;
-- Settings is one row. It is changed, never added or removed.
revoke insert, delete on app.settings from apex_app;

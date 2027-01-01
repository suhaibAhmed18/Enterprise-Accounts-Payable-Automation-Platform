-- Keys for other systems, and answers that were already given to them.
create table app.api_keys (
  id uuid primary key default uuidv7(),
  name text not null,
  -- The first letters, so that people recognize a key in a list. The key itself is shown once and never kept.
  prefix text not null,
  key_hash bytea not null unique,
  scopes text[] not null check (scopes <@ array['invoices.read', 'invoices.add', 'invoices.post', 'master.write'] and cardinality(scopes) > 0),
  -- Null is every company.
  company_ids uuid[],
  created_by uuid references app.users on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz
);
-- The same request with the same Idempotency-Key gets the same answer and does nothing twice.
create table app.api_answers (
  key_id uuid not null references app.api_keys on delete cascade,
  idempotency_key text not null,
  request_hash bytea not null,
  answer jsonb not null,
  created_at timestamptz not null default now(),
  primary key (key_id, idempotency_key)
);
create index api_answers_old on app.api_answers (created_at);

-- False when the page itself decides which of our companies is meant.
alter table app.invoices add column company_given boolean not null default true;

-- For reports over a period.
create index invoices_by_date on app.invoices (invoice_date);
create index problems_ended on app.problems (ended_at) where state <> 'open';

-- Who approves what, in versions, and every single decision.

create table app.approver_groups (
  id uuid primary key default uuidv7(),
  name text not null
);
create unique index approver_groups_name on app.approver_groups (lower(name));
create table app.approver_group_members (
  group_id uuid not null references app.approver_groups on delete cascade,
  user_id uuid not null references app.users on delete cascade,
  primary key (group_id, user_id)
);

create table app.rule_versions (
  id uuid primary key default uuidv7(),
  version int not null unique,
  state text not null check (state in ('draft', 'live', 'old')),
  rules jsonb not null,
  note text,
  created_by uuid references app.users on delete set null,
  created_at timestamptz not null default now(),
  published_by uuid references app.users on delete set null,
  published_at timestamptz
);
create unique index rule_versions_one_live on app.rule_versions (state) where state = 'live';
create unique index rule_versions_one_draft on app.rule_versions (state) where state = 'draft';
-- A version that was in use stays as it was, because old decisions point to it.
create function app.keep_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' then raise exception 'Rules that were in use cannot be deleted.'; end if;
    return old;
  end if;
  if old.state <> 'draft' and (new.rules is distinct from old.rules or new.version <> old.version or new.state = 'draft') then
    raise exception 'Rules that were in use cannot be changed.';
  end if;
  return new;
end $$;
create trigger keep_rules before update or delete on app.rule_versions for each row execute function app.keep_rules();

create table app.approvals (
  id uuid primary key default uuidv7(),
  invoice_id uuid not null references app.invoices on delete cascade,
  rule_version_id uuid not null references app.rule_versions,
  rule_name text not null,
  -- What was approved. When any of it changes, the approval is worth nothing.
  fingerprint text not null,
  state text not null default 'open' check (state in ('open', 'approved', 'rejected', 'canceled')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index approvals_open on app.approvals (invoice_id) where state = 'open';
create index approvals_invoice on app.approvals (invoice_id, started_at);

create table app.approval_steps (
  id uuid primary key default uuidv7(),
  approval_id uuid not null references app.approvals on delete cascade,
  position int not null,
  name text not null,
  need text not null check (need in ('all', 'one')),
  state text not null default 'waiting' check (state in ('waiting', 'open', 'done')),
  opened_at timestamptz,
  unique (approval_id, position)
);
create table app.approval_tasks (
  id uuid primary key default uuidv7(),
  step_id uuid not null references app.approval_steps on delete cascade,
  user_id uuid not null references app.users on delete restrict,
  -- The person who was meant, when somebody stands in.
  instead_of uuid references app.users on delete restrict,
  state text not null default 'open' check (state in ('open', 'approved', 'rejected', 'passed', 'skipped')),
  comment text,
  decided_at timestamptz,
  reminded_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index approval_tasks_once on app.approval_tasks (step_id, user_id) where state = 'open';
create index approval_tasks_person on app.approval_tasks (user_id) where state = 'open';
create index approval_tasks_step on app.approval_tasks (step_id);

create table app.postings (
  id uuid primary key default uuidv7(),
  invoice_id uuid not null references app.invoices on delete cascade,
  state text not null check (state in ('sending', 'posted', 'failed')),
  code text,
  message text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  started_by uuid references app.users on delete set null
);
create index postings_invoice on app.postings (invoice_id, started_at);
-- Never two at the same time for one invoice.
create unique index postings_one on app.postings (invoice_id) where state = 'sending';

revoke execute on all functions in schema app from public;

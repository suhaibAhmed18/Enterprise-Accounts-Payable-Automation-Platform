-- What the nightly backup did, so that people see in the product whether it still works.
create table app.backups (
  id uuid primary key default uuidv7(),
  kind text not null check (kind in ('backup', 'check')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  good boolean,
  note text,
  bytes bigint
);
create index backups_latest on app.backups (kind, started_at desc);
-- The program only reads it. The backup runs with a login of its own.
revoke insert, update, delete on app.backups from apex_app;

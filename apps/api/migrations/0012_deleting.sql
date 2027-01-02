-- After how many years finished invoices go. Empty keeps them without an end. It begins on a day a month later, so that finance
-- controllers and auditors hear of it before anything is gone.
alter table app.settings
  add column keep_years int check (keep_years between 5 and 15),
  add column delete_from date,
  add constraint settings_deleting check ((keep_years is null) = (delete_from is null));

-- Pages of deleted invoices. They leave the storage in the same night, and the backup once no copy of the database there names them any more.
create table app.gone_files (
  place text primary key,
  gone_at timestamptz not null default now(),
  stored boolean not null default true
);

-- When the details of somebody who left were taken out. Their decisions stay, under a name that says nothing.
alter table app.users add column removed_at timestamptz, add constraint users_removed check (removed_at is null or not active);

create index invoices_finished on app.invoices (received_at) where state in ('posted', 'rejected');
create index bank_changes_invoice on app.bank_changes (invoice_id);

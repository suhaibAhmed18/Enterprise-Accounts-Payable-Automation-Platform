-- Where the ERP books what is not a line of its own on the invoice.
alter table app.companies
  add column tax_account_id uuid,
  add column freight_account_id uuid,
  add column erp_exempt_group text,
  add foreign key (id, tax_account_id) references app.accounts (company_id, id),
  add foreign key (id, freight_account_id) references app.accounts (company_id, id);

-- The day where the organization works, not where the server stands.
create function app.today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone (select time_zone from app.settings))::date
$$;
revoke execute on function app.today() from public;
grant execute on function app.today() to apex_app;

-- Two people who edit the same entry must notice each other.
alter table app.companies add column version int not null default 1;
alter table app.branches add column version int not null default 1;
alter table app.departments add column version int not null default 1;
alter table app.settings add column version int not null default 1;

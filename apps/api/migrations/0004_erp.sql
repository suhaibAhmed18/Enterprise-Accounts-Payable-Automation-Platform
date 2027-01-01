-- Where the ERP books what is not a line of its own on the invoice.
alter table app.companies
  add column tax_account_id uuid,
  add column freight_account_id uuid,
  add column erp_exempt_group text,
  add foreign key (id, tax_account_id) references app.accounts (company_id, id),
  add foreign key (id, freight_account_id) references app.accounts (company_id, id);

alter table app.companies drop column tax_account_id, drop column freight_account_id, drop column erp_exempt_group;
alter table app.companies drop column version;
alter table app.branches drop column version;
alter table app.departments drop column version;
alter table app.settings drop column version;
drop function app.today();

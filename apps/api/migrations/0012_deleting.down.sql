drop index app.bank_changes_invoice;
drop index app.invoices_finished;
alter table app.users drop constraint users_removed, drop column removed_at;
drop table app.gone_files;
alter table app.settings drop constraint settings_deleting, drop column delete_from, drop column keep_years;

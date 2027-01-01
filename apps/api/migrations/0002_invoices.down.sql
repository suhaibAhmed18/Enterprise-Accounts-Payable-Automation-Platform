drop table app.bank_changes, app.comments, app.problems, app.invoice_hands, app.invoice_lines, app.invoices, app.messages, app.mailboxes, app.order_lines, app.orders, app.bank_accounts, app.supplier_companies, app.suppliers, app.cost_centers, app.accounts;
drop index app.companies_erp;
alter table app.companies drop column connection_id, drop column erp_company_id, drop column cost_dimension, drop column erp_synced_at, drop column erp_problem;
drop table app.connections;

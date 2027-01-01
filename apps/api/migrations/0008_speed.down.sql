drop index app.approval_tasks_decided, app.orders_by_date, app.invoices_received, app.invoices_open, app.invoices_total, app.suppliers_name_part, app.invoices_supplier_part, app.invoices_order_part, app.invoices_number_part;
create index invoices_received on app.invoices (received_at desc);
drop extension if exists pg_trgm;

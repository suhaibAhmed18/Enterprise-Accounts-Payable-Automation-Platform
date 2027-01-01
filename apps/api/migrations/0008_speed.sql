-- For installations with years of invoices. Measured with 500,000 of them, see scripts/load-test.mjs.

-- Finds parts of words. It comes with PostgreSQL, and the owner of a database may add it.
create extension if not exists pg_trgm with schema public;
create index invoices_number_part on app.invoices using gin (number public.gin_trgm_ops);
create index invoices_order_part on app.invoices using gin (order_number public.gin_trgm_ops);
create index invoices_supplier_part on app.invoices using gin (supplier_name public.gin_trgm_ops);
create index suppliers_name_part on app.suppliers using gin (name public.gin_trgm_ops);
create index invoices_total on app.invoices (total desc nulls last, id desc);

-- What is still open is a small part of everything, and nearly everybody looks only at it.
create index invoices_open on app.invoices (received_at desc, id desc) where state not in ('posted', 'rejected');
drop index app.invoices_received;
create index invoices_received on app.invoices (received_at desc, id desc);
create index orders_by_date on app.orders (order_date desc nulls last, id desc);
create index approval_tasks_decided on app.approval_tasks (user_id, decided_at desc) where state in ('approved', 'rejected');

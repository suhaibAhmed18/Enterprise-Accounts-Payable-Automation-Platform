-- Finds at once whether somebody has signed in from an address before. Wrong passwords are counted apart there, see attempts.ts.
-- It has to take the same time for everybody, or the time would tell who has an account.
create index audit_sign_ins on app.audit_log (actor_id, ip, at) where action = 'person.signed_in';

-- Who typed the bank details into an invoice. Null when they were read from the page. They cannot confirm that account later.
alter table app.invoices add column bank_by uuid references app.users on delete set null;

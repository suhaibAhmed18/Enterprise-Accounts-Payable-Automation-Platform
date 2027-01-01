drop index app.problems_ended;
drop index app.invoices_by_date;
alter table app.invoices drop column company_given;
drop table app.api_answers, app.api_keys;

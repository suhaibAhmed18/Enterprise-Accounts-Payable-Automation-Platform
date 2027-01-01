-- Suppliers with their bank details, orders, and invoices with everything that can be wrong with them.

create table app.connections (
  id uuid primary key default uuidv7(),
  name text not null,
  -- 'business_central' is called by us, 'api' fetches from us.
  kind text not null check (kind in ('business_central', 'api')),
  settings jsonb not null default '{}',
  secret bytea,
  state text not null default 'new' check (state in ('new', 'working', 'broken')),
  problem text,
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index connections_name on app.connections (lower(name));

alter table app.companies
  add column connection_id uuid references app.connections on delete restrict,
  add column erp_company_id text,
  add column cost_dimension text,
  -- Where the last fetch of suppliers, accounts and orders ended.
  add column erp_synced_at timestamptz,
  add column erp_problem text;
create unique index companies_erp on app.companies (connection_id, erp_company_id);

create table app.accounts (
  id uuid primary key default uuidv7(),
  company_id uuid not null references app.companies on delete cascade,
  number text not null,
  name text not null,
  active boolean not null default true,
  erp_id text,
  unique (company_id, id),
  unique (company_id, number)
);
create table app.cost_centers (
  id uuid primary key default uuidv7(),
  company_id uuid not null references app.companies on delete cascade,
  code text not null,
  name text not null,
  active boolean not null default true,
  erp_id text,
  erp_dimension_id text,
  unique (company_id, id),
  unique (company_id, code)
);

-- ------------------------------------------------ suppliers
create table app.suppliers (
  id uuid primary key default uuidv7(),
  name text not null,
  name_key text not null,
  email text,
  phone text,
  street text,
  city text,
  state text,
  zip text,
  tax_id bytea,
  tax_id_mac bytea,
  tax_id_last4 text,
  terms_days int check (terms_days between 0 and 365),
  orders_not_needed boolean not null default false,
  blocked_reason text,
  -- Where the fields stand on the invoices of this supplier, learned from corrections.
  layout jsonb,
  version int not null default 1,
  created_at timestamptz not null default now()
);
create index suppliers_name_key on app.suppliers (name_key);
create index suppliers_tax_id on app.suppliers (tax_id_mac);

-- What is different for one company: the number in its ERP and where its invoices are booked.
create table app.supplier_companies (
  supplier_id uuid not null references app.suppliers on delete cascade,
  company_id uuid not null references app.companies on delete cascade,
  erp_id text,
  erp_number text,
  account_id uuid,
  cost_center_id uuid,
  primary key (supplier_id, company_id),
  foreign key (company_id, account_id) references app.accounts (company_id, id),
  foreign key (company_id, cost_center_id) references app.cost_centers (company_id, id)
);
create unique index supplier_companies_erp on app.supplier_companies (company_id, erp_id);

create table app.bank_accounts (
  id uuid primary key default uuidv7(),
  supplier_id uuid not null references app.suppliers on delete cascade,
  bank_name text,
  routing bytea not null,
  account bytea not null,
  -- A fingerprint made with a key outside the database, for comparing without opening.
  mac bytea not null,
  last4 text not null,
  active boolean not null default true,
  confirmed_at timestamptz not null default now(),
  confirmed_by uuid references app.users on delete set null,
  unique (supplier_id, mac)
);

-- ------------------------------------------------ orders, as the ERP knows them
create table app.orders (
  id uuid primary key default uuidv7(),
  company_id uuid not null references app.companies on delete cascade,
  supplier_id uuid not null references app.suppliers on delete restrict,
  number text not null,
  order_date date,
  currency text not null default 'USD',
  total numeric(15, 2) not null default 0,
  state text not null default 'open' check (state in ('open', 'closed', 'canceled')),
  buyer_id uuid references app.users on delete set null,
  erp_id text,
  updated_at timestamptz not null default now(),
  unique (company_id, id)
);
create unique index orders_number on app.orders (company_id, upper(number));
create index orders_supplier on app.orders (supplier_id);
create table app.order_lines (
  id uuid primary key default uuidv7(),
  order_id uuid not null references app.orders on delete cascade,
  line_no int not null,
  item_number text,
  description text not null,
  quantity numeric(16, 5) not null,
  unit_price numeric(18, 5) not null,
  amount numeric(15, 2) not null,
  -- What the ERP says was invoiced, also without us.
  erp_invoiced numeric(16, 5) not null default 0,
  account_id uuid references app.accounts on delete set null,
  unique (order_id, line_no)
);

-- ------------------------------------------------ how invoices arrive
create table app.mailboxes (
  id uuid primary key default uuidv7(),
  name text not null,
  company_id uuid not null references app.companies on delete restrict,
  host text not null,
  port int not null default 993 check (port between 1 and 65535),
  username text not null,
  sign_in text not null default 'password' check (sign_in in ('password', 'microsoft')),
  settings jsonb not null default '{}',
  secret bytea not null,
  folder text not null default 'INBOX',
  active boolean not null default true,
  -- IMAP numbers messages within one life of the folder.
  uid_validity bigint,
  last_uid bigint not null default 0,
  checked_at timestamptz,
  problem text
);
create table app.messages (
  id uuid primary key default uuidv7(),
  mailbox_id uuid not null references app.mailboxes on delete cascade,
  message_key text not null,
  sender text,
  subject text,
  received_at timestamptz not null default now(),
  state text not null check (state in ('added', 'nothing', 'refused')),
  note text,
  unique (mailbox_id, message_key)
);

-- ------------------------------------------------ invoices
create table app.invoices (
  id uuid primary key default uuidv7(),
  company_id uuid not null references app.companies on delete restrict,
  supplier_id uuid references app.suppliers on delete restrict,
  branch_id uuid,
  department_id uuid,
  state text not null default 'reading' check (state in ('reading', 'checks', 'approval', 'posting', 'posted', 'rejected')),
  source text not null check (source in ('upload', 'email', 'api')),
  message_id uuid references app.messages on delete set null,
  sender text,
  file_id uuid references app.files on delete restrict,
  supplier_name text,
  number text,
  number_key text,
  invoice_date date,
  due_date date,
  order_number text,
  order_id uuid,
  currency text not null default 'USD',
  subtotal numeric(15, 2),
  freight numeric(15, 2),
  tax numeric(15, 2),
  tax_rate numeric(7, 4),
  total numeric(15, 2),
  bank_routing bytea,
  bank_account bytea,
  bank_mac bytea,
  bank_last4 text,
  -- What the reader found, with confidence and place on the page. Kept as it was.
  reading jsonb,
  reading_problem text,
  unsure text[] not null default '{}',
  entered_by uuid references app.users on delete set null,
  received_at timestamptz not null default now(),
  read_at timestamptz,
  approved_at timestamptz,
  posting_date date,
  posted_at timestamptz,
  erp_id text,
  erp_number text,
  ended_reason text,
  version int not null default 1,
  foreign key (company_id, branch_id) references app.branches (company_id, id),
  foreign key (company_id, department_id) references app.departments (company_id, id),
  foreign key (company_id, order_id) references app.orders (company_id, id),
  check (state in ('reading', 'checks', 'rejected') or (number is not null and invoice_date is not null and total is not null and supplier_id is not null))
);
create index invoices_list on app.invoices (company_id, state, received_at desc);
create index invoices_received on app.invoices (received_at desc);
create index invoices_twins on app.invoices (supplier_id, number_key);
create index invoices_totals on app.invoices (supplier_id, total);
create index invoices_order on app.invoices (order_id);
create index invoices_file on app.invoices (file_id);

create table app.invoice_lines (
  id uuid primary key default uuidv7(),
  invoice_id uuid not null references app.invoices on delete cascade,
  line_no int not null,
  item_number text,
  description text not null,
  quantity numeric(16, 5) not null,
  unit_price numeric(18, 5) not null,
  amount numeric(15, 2) not null,
  order_line_id uuid references app.order_lines on delete set null,
  account_id uuid references app.accounts on delete restrict,
  cost_center_id uuid references app.cost_centers on delete restrict,
  unique (invoice_id, line_no)
);
create index invoice_lines_order on app.invoice_lines (order_line_id);

-- Everybody who entered or changed numbers of an invoice. They may not approve it.
create table app.invoice_hands (
  invoice_id uuid not null references app.invoices on delete cascade,
  user_id uuid not null references app.users on delete cascade,
  primary key (invoice_id, user_id)
);

create table app.problems (
  id uuid primary key default uuidv7(),
  invoice_id uuid not null references app.invoices on delete cascade,
  kind text not null,
  key text not null,
  grouping text not null check (grouping in ('missing', 'amount', 'fraud', 'waiting')),
  field text,
  facts jsonb not null default '{}',
  -- 'gone' disappeared by itself when the invoice was corrected, 'accepted' was waved through with a reason.
  state text not null default 'open' check (state in ('open', 'gone', 'accepted')),
  owner_id uuid references app.users on delete set null,
  owner_role text,
  opened_at timestamptz not null default now(),
  owned_at timestamptz not null default now(),
  reminded_at timestamptz,
  ended_at timestamptz,
  ended_by uuid references app.users on delete set null,
  reason text,
  check ((state = 'open') = (ended_at is null)),
  check (state <> 'accepted' or (reason is not null and ended_by is not null))
);
create unique index problems_open on app.problems (invoice_id, kind, key) where state = 'open';
create index problems_invoice on app.problems (invoice_id, opened_at);
create index problems_owner on app.problems (owner_id) where state = 'open';
create index problems_waiting on app.problems (opened_at) where state = 'open';

create table app.comments (
  id uuid primary key default uuidv7(),
  invoice_id uuid not null references app.invoices on delete cascade,
  user_id uuid references app.users on delete set null,
  text text not null,
  created_at timestamptz not null default now()
);
create index comments_invoice on app.comments (invoice_id, created_at);

-- A new account counts only after one person called the supplier and another one confirmed it.
create table app.bank_changes (
  id uuid primary key default uuidv7(),
  supplier_id uuid not null references app.suppliers on delete cascade,
  invoice_id uuid references app.invoices on delete set null,
  bank_name text,
  routing bytea not null,
  account bytea not null,
  mac bytea not null,
  last4 text not null,
  state text not null default 'open' check (state in ('open', 'called', 'confirmed', 'refused')),
  entered_by uuid references app.users on delete set null,
  opened_at timestamptz not null default now(),
  called_by uuid references app.users on delete set null,
  called_at timestamptz,
  called_number text,
  called_person text,
  decided_by uuid references app.users on delete set null,
  decided_at timestamptz,
  note text,
  constraint two_people check (state <> 'confirmed' or decided_by is null or (decided_by is distinct from called_by and decided_by is distinct from entered_by)),
  check (state not in ('called', 'confirmed') or called_at is not null)
);
create unique index bank_changes_open on app.bank_changes (supplier_id, mac) where state in ('open', 'called');

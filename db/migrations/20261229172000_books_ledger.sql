-- One taxpayer's books. This row is also what is locked while an entry or an account is changed.
create table books_ledgers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null unique references taxpayers,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  opened_by uuid not null references users
);

create table books_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null references taxpayers,
  code text not null check (code ~ '^[0-9A-Za-z.-]{1,10}$'),
  name text not null check (char_length(name) between 1 and 100),
  type text not null check (type in ('asset', 'liability', 'equity', 'income', 'expense')),
  -- Cash or bank.
  is_cash boolean not null default false,
  -- Its group in the cash-flow report; never used for a cash account.
  flow text not null check (flow in ('operating', 'investing', 'financing')),
  owner_user_id uuid null references users,
  private boolean not null default false,
  archived_at timestamptz null,
  constraint books_accounts_code_once unique (taxpayer_id, code),
  constraint books_accounts_cash_is_asset check (type = 'asset' or not is_cash),
  constraint books_accounts_cash_has_owner check (is_cash = (owner_user_id is not null)),
  constraint books_accounts_private_is_cash check (is_cash or not private)
);

create table books_entries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null references taxpayers,
  number integer not null,
  current_version integer not null,
  created_by uuid not null references users,
  unique (taxpayer_id, number)
);

create table books_entry_versions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  entry_id uuid not null references books_entries,
  version integer not null,
  entry_date date not null,
  description text not null check (char_length(description) between 1 and 500),
  cancelled boolean not null default false,
  saved_by uuid not null references users,
  unique (entry_id, version)
);

create table books_lines (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references books_entry_versions,
  position integer not null,
  account_id uuid not null references books_accounts,
  debit numeric(18, 2) not null default 0,
  credit numeric(18, 2) not null default 0,
  memo text null check (char_length(memo) <= 200),
  unique (version_id, position),
  constraint books_lines_one_side check (debit >= 0 and credit >= 0 and (debit > 0) <> (credit > 0))
);

create index books_lines_account on books_lines (account_id);

create function books_keep_history() returns trigger
language plpgsql
as $$
begin
  raise exception 'a saved row of % is never changed or deleted', tg_table_name;
end
$$;

create trigger books_entry_versions_kept before update or delete on books_entry_versions
  for each row execute function books_keep_history();
create trigger books_lines_kept before update or delete on books_lines
  for each row execute function books_keep_history();

insert into access_actions (name) values
  ('books.ledger.open'),
  ('books.entry.view'),
  ('books.entry.create'),
  ('books.entry.edit'),
  ('books.entry.delete'),
  ('books.report.view'),
  ('books.account.view'),
  ('books.account.post'),
  ('books.account.edit'),
  ('books.account.create'),
  ('books.account.delete');

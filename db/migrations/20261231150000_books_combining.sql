-- A proposal to carry one taxpayer's books into another's, with the accounts picked and who has agreed.
create table books_combinings (
  id uuid primary key default gen_random_uuid(),
  from_taxpayer_id uuid not null references taxpayers,
  to_taxpayer_id uuid not null references taxpayers,
  -- The last day of the old books.
  day date not null,
  -- The account of the new books for each account of the old ones, by id.
  accounts jsonb not null,
  result_account_id uuid null,
  -- What the old books held when it was proposed. An agreement counts for exactly that.
  held text not null,
  proposed_by uuid not null references users,
  created_at timestamptz not null default now(),
  agreed_by uuid[] not null default '{}',
  ended_as text null check (ended_as in ('done', 'refused', 'replaced')),
  ended_at timestamptz null,
  ended_by uuid null references users,
  check (from_taxpayer_id <> to_taxpayer_id),
  check ((ended_as is null) = (ended_at is null) and (ended_as is null) = (ended_by is null))
);
create unique index books_combinings_open_once on books_combinings (from_taxpayer_id) where ended_as is null;

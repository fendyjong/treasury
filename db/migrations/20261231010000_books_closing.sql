-- The last day of books that were carried into another taxpayer's; both columns are null while the books are open.
alter table books_ledgers
  add column closed_on date null,
  add column carried_into uuid null references taxpayers,
  add constraint books_ledgers_closed_into check ((closed_on is null) = (carried_into is null)),
  add constraint books_ledgers_closed_at_year_end
    check (extract(month from closed_on) = 12 and extract(day from closed_on) = 31),
  add constraint books_ledgers_into_another check (carried_into <> taxpayer_id);

-- Made by a closing and by nobody's form.
alter table books_entries add column carried boolean not null default false;

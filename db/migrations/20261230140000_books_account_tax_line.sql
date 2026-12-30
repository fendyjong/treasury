-- What the account counts as in the tax reports: a key of the list of its household's country, which the code holds.
alter table books_accounts add column tax_line text null;
-- Who said that it does not count for tax, and when; null with any other line.
alter table books_accounts add column tax_line_by uuid null references users;
alter table books_accounts add column tax_line_at timestamptz null;

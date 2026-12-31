-- The currency of a cash account when it is not that of the books.
alter table books_accounts
  add column currency text null check (currency ~ '^[A-Z]{3}$'),
  add constraint books_accounts_currency_is_cash check (is_cash or currency is null);

-- On such an account a line has its amount in that currency. A debit with a rate was bought, a debit without one was moved
-- in from another account, and a credit goes out. The rate is what one unit of the currency costs in that of the books.
alter table books_lines
  add column foreign_amount numeric(18, 2) null check (foreign_amount > 0),
  add column rate numeric(26, 16) null check (rate > 0),
  add column bought_on date null,
  add constraint books_lines_rate_has_day check ((rate is null) = (bought_on is null)),
  add constraint books_lines_bought_is_debit check (rate is null or (foreign_amount is not null and debit > 0));

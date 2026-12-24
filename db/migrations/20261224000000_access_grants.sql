-- Access given by one user to another: for everything under a taxpayer, or for one record under it.
create table access_grants (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  to_user_id uuid not null references users,
  taxpayer_id uuid not null references taxpayers,
  -- All three are null for the whole taxpayer. The label is the record's name when the grant was given.
  record_kind text null,
  record_id uuid null,
  record_label text null,
  given_by uuid not null references users,
  -- The last day it counts, in UTC.
  ends_on date null,
  taken_back_at timestamptz null,
  constraint access_grants_not_to_oneself check (to_user_id <> given_by),
  constraint access_grants_record_whole check (num_nulls(record_kind, record_id, record_label) in (0, 3))
);

create table access_grant_actions (
  grant_id uuid not null references access_grants on delete cascade,
  action text not null references access_actions,
  primary key (grant_id, action)
);

-- One row per household that ever saved a key or a model. It goes with its household.
create table assistant_settings (
  household_id uuid primary key references households on delete cascade,
  -- The household's OpenRouter key, encrypted with SECRET_KEY. Null: no assistant.
  key_sealed bytea null,
  -- Its last four characters, so that two keys can be told apart.
  key_end text null,
  key_set_by uuid null references users,
  key_set_at timestamptz null,
  -- OpenRouter's id of the model. Null: not picked yet.
  model text null,
  constraint assistant_settings_key_whole check (num_nulls(key_sealed, key_end, key_set_by, key_set_at) in (0, 4))
);

-- One row per request to a model, with what OpenRouter charged for it, in dollars.
create table assistant_usage (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households,
  user_id uuid not null references users,
  at timestamptz not null default now(),
  model text not null,
  cost numeric(12, 6) not null check (cost >= 0)
);

create index assistant_usage_month on assistant_usage (household_id, at);

insert into access_actions (name, scope) values
  ('assistant.settings.view', 'household'),
  ('assistant.settings.edit', 'household');

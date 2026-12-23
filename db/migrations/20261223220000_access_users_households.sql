create table households (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  -- The household it comes from.
  parent_id uuid null references households
);

create table users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name text not null,
  household_id uuid not null references households,
  locale text not null default 'id' check (locale in ('id', 'en', 'zh')),
  password_hash text null,
  -- Encrypted with SECRET_KEY.
  totp_secret bytea null,
  totp_last_step bigint null,
  setup_code_hash bytea null,
  setup_code_expires_at timestamptz null,
  switched_off_at timestamptz null
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  token_hash bytea not null unique,
  user_id uuid not null references users on delete cascade,
  last_used_at timestamptz not null default now()
);

create table sign_in_attempts (
  user_id uuid not null references users on delete cascade,
  address text not null,
  attempts integer not null,
  locked_until timestamptz null,
  primary key (user_id, address)
);

create table taxpayers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  household_id uuid not null references households,
  kind text not null check (kind in ('person', 'business')),
  name text not null,
  -- The user who answers for the record.
  keeper_user_id uuid not null references users,
  -- The record is its keeper's own person.
  is_self boolean not null default false,
  check (kind = 'person' or not is_self)
);

create unique index taxpayers_one_self_per_keeper on taxpayers (keeper_user_id) where is_self;

-- Every part inserts its own actions here, in its own migration.
create table access_actions (
  name text primary key check (name ~ '^[a-z]+\.[a-z]+\.[a-z]+$'),
  scope text not null default 'taxpayer' check (scope in ('taxpayer', 'household'))
);

insert into access_actions (name, scope) values
  ('access.household.view', 'household'),
  ('access.user.view', 'household'),
  ('access.taxpayer.view', 'taxpayer'),
  ('access.taxpayer.create', 'household'),
  ('access.taxpayer.edit', 'taxpayer');

-- The audit log. No foreign keys, so it outlives what it speaks of.
create table access_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  actor_user_id uuid null,
  subject_user_id uuid null,
  detail jsonb null
);

-- Every other user who could approve a step for the user `u`: switched on, setup finished, and in the household of `u`,
-- the one it comes from, one that comes from it, or one that comes from the same household as it does.
create function access_approvers(u uuid) returns setof uuid
language sql stable
as $$
  select other.id
  from users me
  join households mine on mine.id = me.household_id
  join users other on other.id <> me.id and other.switched_off_at is null and other.password_hash is not null
  join households theirs on theirs.id = other.household_id
  where me.id = u
    and (
      theirs.id = mine.id
      or theirs.id = mine.parent_id
      or theirs.parent_id = mine.id
      or theirs.parent_id = mine.parent_id
    )
$$;

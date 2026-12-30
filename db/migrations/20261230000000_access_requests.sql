-- `successor_user_id` takes over when the user is switched off. `added_by` is set while a user who was added has never
-- been in: the first setup that is finished clears it for good.
alter table users
  add column successor_user_id uuid null references users,
  add column added_by uuid null references users,
  add constraint users_not_their_own_successor check (successor_user_id <> id);

-- A step that waits for approval. The person and the household it is about have no foreign key: a request must not keep
-- one from being deleted, and it outlives them. `detail` holds their names as they were when it was made.
create table access_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null,
  proposer_user_id uuid null references users,
  subject_user_id uuid null,
  household_id uuid null,
  detail jsonb not null default '{}',
  -- What may be asked only once at a time. Null means no limit.
  once text null,
  objected_at timestamptz null,
  closed_at timestamptz null,
  outcome text null check (outcome in ('done', 'refused', 'objected', 'withdrawn', 'lapsed')),
  constraint access_requests_outcome_when_closed check ((outcome is null) = (closed_at is null))
);

create unique index access_requests_once on access_requests (kind, once) where closed_at is null;

-- The people asked, fixed when the request is made.
create table access_request_people (
  request_id uuid not null references access_requests,
  user_id uuid not null references users,
  answer text null check (answer in ('approve', 'refuse')),
  answered_at timestamptz null,
  primary key (request_id, user_id),
  constraint access_request_people_answered check ((answer is null) = (answered_at is null))
);

-- Every user who could approve a step for the household `h`: switched on, setup finished, and in `h`, the one it comes
-- from, one that comes from it, or one that comes from the same household as it does.
create function access_household_approvers(h uuid) returns setof uuid
language sql stable
as $$
  select users.id
  from households mine
  join households theirs
    on theirs.id = mine.id
    or theirs.id = mine.parent_id
    or theirs.parent_id = mine.id
    or theirs.parent_id = mine.parent_id
  join users on users.household_id = theirs.id
  where mine.id = h and users.switched_off_at is null and users.password_hash is not null
$$;

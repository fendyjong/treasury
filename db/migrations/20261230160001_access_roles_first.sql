-- The roles of the users that exist: each household's admin is whoever started it, while they are in it and switched on;
-- else its oldest user who can sign in, else its oldest. Everybody else manages.
update users
set role = case when users.id = first.user_id then 'admin' else 'manager' end
from (
  select distinct on (household_id) household_id, id as user_id
  from users
  order by
    household_id,
    (switched_off_at is null and exists (
      select from access_events
      where kind = 'household_started' and actor_user_id = users.id
        and detail ->> 'household' = users.household_id::text
    )) desc,
    (switched_off_at is null and password_hash is not null) desc,
    created_at,
    id
) as first
where first.household_id = users.household_id;

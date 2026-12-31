-- Nobody votes any more on who is in a household or who is its admin. A vote that is still open ends without effect; a move
-- that an admin decides goes on.
update access_requests set closed_at = now(), outcome = 'lapsed'
where closed_at is null and not admin_decides
  and kind in ('user_add', 'user_off', 'user_on', 'role_take', 'household_join');

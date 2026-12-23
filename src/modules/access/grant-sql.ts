import { sql } from 'kysely'
import 'server-only'

/** A grant counts until it is taken back, and through the whole of its last day in UTC. */
export const isLive = sql<boolean>`(access_grants.taken_back_at is null
  and (access_grants.ends_on is null or access_grants.ends_on >= (now() at time zone 'utc')::date))`

export const itsActions = sql<string[]>`array(
  select action from access_grant_actions where grant_id = access_grants.id order by action
)`

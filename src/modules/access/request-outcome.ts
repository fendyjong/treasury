/** How a request that waits for approval stands. A rule without a database: `requests.ts` reads what it needs. */
export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'

/** One of the people asked. `able`: switched on, with a password, now, and for a join still of the household joined. */
export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean }

export type RequestState = {
  kind: string
  createdAt: Date
  objected: boolean
  /** Null for a request from somebody who is not signed in. `inHousehold`: belongs to the household of the request. */
  proposer: { able: boolean; inHousehold: boolean } | null
}

const DAY = 24 * 60 * 60 * 1000
const NEEDED = 3

/** The time given to the people asked, and the one after which a `user_off` that nobody answers takes effect. */
export const ANSWER_TIME = 14 * DAY
export const SILENCE_TIME = 60 * DAY

/** How many of the people asked count now, how many of those approved, and how many approvals are needed. */
export function tally(createdAt: Date, people: Asked[], now: Date) {
  const waits = now.getTime() - createdAt.getTime() < ANSWER_TIME
  const counting = people.filter(({ able, answer }) => able && (answer === 'approve' || (answer === null && waits)))
  return {
    counting: counting.length,
    approved: counting.filter(({ answer }) => answer === 'approve').length,
    needed: Math.min(NEEDED, counting.length),
  }
}

export function outcome(request: RequestState, people: Asked[], now: Date): 'open' | Outcome {
  const { kind, createdAt, objected, proposer } = request
  if (proposer && (!proposer.able || (kind === 'user_add' && !proposer.inHousehold))) return 'lapsed'
  if (people.some(({ answer }) => answer === 'refuse')) return 'refused'

  const { counting, approved, needed } = tally(createdAt, people, now)
  if (approved > 0 && approved >= needed) return 'done'
  if (counting > 0) return 'open'

  if (kind === 'user_off') {
    if (objected) return 'objected'
    return now.getTime() - createdAt.getTime() >= SILENCE_TIME ? 'done' : 'open'
  }
  // The proposer alone, when there was nobody to ask.
  if (people.length === 0 && proposer && (kind === 'user_add' || kind === 'user_on')) return 'done'
  return 'lapsed'
}

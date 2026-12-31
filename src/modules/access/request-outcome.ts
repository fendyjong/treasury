/** How a request that waits for approval stands. A rule without a database: `requests.ts` reads what it needs. */
export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'

/**
 * One of the people asked, as they are now. `able`: switched on, with a password, and for a step that lets somebody into a
 * household still of that household. `admin`: an admin of the household it is about.
 */
export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean; admin: boolean }

export type RequestState = {
  createdAt: Date
  /** An admin's answer alone decides it, and nobody's when nobody was asked. */
  adminDecides: boolean
  /** Null for a request from somebody who is not signed in. */
  proposer: { able: boolean } | null
}

const DAY = 24 * 60 * 60 * 1000
const NEEDED = 3

/** The time given to the people asked. */
export const ANSWER_TIME = 14 * DAY

/** How many of the people asked count now, how many of those approved, and how many approvals are needed. */
export function tally(createdAt: Date, people: Asked[], now: Date, adminDecides: boolean) {
  const waits = now.getTime() - createdAt.getTime() < ANSWER_TIME
  const counting = people.filter(
    ({ able, admin, answer }) =>
      able && (admin || !adminDecides) && (answer === 'approve' || (answer === null && waits))
  )
  return {
    counting: counting.length,
    approved: counting.filter(({ answer }) => answer === 'approve').length,
    needed: adminDecides ? 1 : Math.min(NEEDED, counting.length),
  }
}

export function outcome(request: RequestState, people: Asked[], now: Date): 'open' | Outcome {
  const { createdAt, adminDecides, proposer } = request
  if (proposer && !proposer.able) return 'lapsed'
  if (people.some(({ answer, admin }) => answer === 'refuse' && (admin || !adminDecides))) return 'refused'

  const { counting, approved, needed } = tally(createdAt, people, now, adminDecides)
  if (approved > 0 && approved >= needed) return 'done'
  if (counting > 0) return 'open'

  // Without a proposer nobody at all would have agreed to it.
  return adminDecides && people.length === 0 && proposer ? 'done' : 'lapsed'
}

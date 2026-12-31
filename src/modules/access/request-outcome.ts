/** How a request that waits for approval stands. A rule without a database: `requests.ts` reads what it needs. */
export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'

/**
 * One of the people asked, as they are now. `able`: switched on, with a password, and for a step that lets somebody into a
 * household still of that household. `admin`: an admin of the household it is about.
 */
export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean; admin: boolean }

export type RequestState = {
  kind: string
  createdAt: Date
  objected: boolean
  /** An admin's answer alone decides it, and nobody's when nobody was asked. */
  adminDecides: boolean
  /** Null for a request from somebody who is not signed in. `inHousehold`: belongs to the household of the request. */
  proposer: { able: boolean; inHousehold: boolean } | null
}

const DAY = 24 * 60 * 60 * 1000
const NEEDED = 3

/**
 * The time given to the people asked, which is also the least before most steps by approval take effect, and the one after
 * which a step that can be objected to takes effect when nobody answers.
 */
export const ANSWER_TIME = 14 * DAY
export const SILENCE_TIME = 60 * DAY

/** The steps against a person, who can stop them by an objection. */
export const canBeObjectedTo = (kind: string) => kind === 'user_off' || kind === 'role_take'

/** The steps that enough approvals do not carry out before `ANSWER_TIME` is over, so that there is time to stop them. */
const waitsWithApprovals = (kind: string) =>
  canBeObjectedTo(kind) || ['user_add', 'user_on', 'household_join'].includes(kind)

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
  const { kind, createdAt, objected, adminDecides, proposer } = request
  if (proposer && (!proposer.able || (kind === 'user_add' && !proposer.inHousehold))) return 'lapsed'
  if (people.some(({ answer, admin }) => answer === 'refuse' && (admin || !adminDecides))) return 'refused'
  if (objected && canBeObjectedTo(kind) && !adminDecides) return 'objected'

  const age = now.getTime() - createdAt.getTime()
  const { counting, approved, needed } = tally(createdAt, people, now, adminDecides)
  if (approved > 0 && approved >= needed)
    return adminDecides || !waitsWithApprovals(kind) || age >= ANSWER_TIME ? 'done' : 'open'
  if (counting > 0) return 'open'

  // Without a proposer nobody at all would have agreed to it.
  if (adminDecides) return people.length === 0 && proposer ? 'done' : 'lapsed'
  if (canBeObjectedTo(kind)) return age >= SILENCE_TIME ? 'done' : 'open'
  // The proposer alone, when there was nobody to ask.
  if (people.length === 0 && proposer && (kind === 'user_add' || kind === 'user_on')) return 'done'
  return 'lapsed'
}

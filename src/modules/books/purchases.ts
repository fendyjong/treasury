import { fromHundredths, toHundredths, valueAt, type What } from './money'

const ZERO = BigInt(0)

/** A line on such an account. `amount` is in its currency; `value`, in that of the books, counts for a purchase alone. */
export type Move = {
  account: string
  what: What
  amount: string
  value: string
  rate: string | null
  day: string | null
}
/** An entry with its lines on accounts of one currency. One that is saved for the first time has no number yet. */
export type Moves = { entry: string; number: number | null; date: string; lines: Move[] }
/** A part of a purchase that is still there: the day and the rate it was bought at, its amount and its value. */
export type Purchase = { day: string; amount: string; rate: string; value: string }
/** What a line took: its value, and the parts of purchases it is made of. */
export type Taken = { value: string; parts: Omit<Purchase, 'value'>[] }

/** A part while it is counted, in hundredths. */
type Part = { day: string; rate: string; amount: bigint; value: bigint }

/** By date and, on one day, by number; one that has none yet comes last. */
export const inOrder = (one: Moves, other: Moves) =>
  one.date === other.date ? (one.number ?? Infinity) - (other.number ?? Infinity) : one.date < other.date ? -1 : 1

/** Puts a part behind those of its day and of earlier ones, so that the oldest always stands first. */
function join(parts: Part[], part: Part) {
  const later = parts.findIndex(({ day }) => day > part.day)
  parts.splice(later < 0 ? parts.length : later, 0, part)
}

/** Takes an amount from the front of the parts, or all there is, and gives what it took. */
function take(parts: Part[], amount: bigint) {
  const taken: Part[] = []
  let left = amount
  while (left > ZERO && parts.length > 0) {
    const first = parts[0]
    if (first.amount <= left) {
      taken.push(first)
      parts.shift()
      left -= first.amount
      continue
    }
    const rest = first.amount - left
    const worth = toHundredths(valueAt(fromHundredths(rest), first.rate) ?? '0')
    // Never more than the purchase was, or the part that is taken would be worth less than nothing.
    const kept = worth < first.value ? worth : first.value
    taken.push({ ...first, amount: left, value: first.value - kept })
    parts[0] = { ...first, amount: rest, value: kept }
    left = ZERO
  }
  return { taken, isWhole: left === ZERO }
}

/**
 * Follows foreign money of one currency through the entries that touch it, by date and number. What is bought joins its
 * account; what goes out is taken from the oldest purchases there; what is moved in is taken from what went out in the
 * same entry and keeps its days and rates. For each entry it gives what each of its lines took: undefined for a purchase,
 * and null when there was not that much or when it is worth nothing; the counting goes on with what there was. `held` is
 * what each account holds at the end, the oldest first.
 */
export function replay(entries: Moves[]) {
  const accounts = new Map<string, Part[]>()
  const on = (account: string) => {
    const parts = accounts.get(account) ?? []
    accounts.set(account, parts)
    return parts
  }
  const taken = new Map<string, (Taken | null | undefined)[]>()
  for (const { entry, date, lines } of entries.toSorted(inOrder)) {
    for (const { account, what, amount, value, rate, day } of lines)
      if (what === 'bought')
        join(on(account), { day: day ?? date, rate: rate!, amount: toHundredths(amount), value: toHundredths(value) })

    const answers: (Taken | null | undefined)[] = lines.map(() => undefined)
    const moving: Part[] = []
    for (const step of ['out', 'moved'] as const)
      for (const [index, { account, what, amount }] of lines.entries()) {
        if (what !== step) continue
        const from = step === 'out' ? on(account) : moving
        const { taken: parts, isWhole } = take(from, toHundredths(amount))
        for (const part of parts) join(step === 'out' ? moving : on(account), part)
        const value = parts.reduce((sum, part) => sum + part.value, ZERO)
        answers[index] =
          isWhole && value > ZERO
            ? {
                value: fromHundredths(value),
                parts: parts.map(({ day, rate, amount }) => ({ day, rate, amount: fromHundredths(amount) })),
              }
            : null
      }
    taken.set(entry, answers)
  }
  const held = new Map(
    [...accounts].map(([account, parts]): [string, Purchase[]] => [
      account,
      parts.map(({ day, rate, amount, value }) => ({
        day,
        amount: fromHundredths(amount),
        rate,
        value: fromHundredths(value),
      })),
    ])
  )
  return { taken, held }
}

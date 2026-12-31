import { can } from '@/modules/access/check'
import 'server-only'
import { fromHundredths, sumOf, toHundredths } from './money'
import { foreignBalances } from './purchases'
import { balanceSheet, byMonth, profitLoss, type Section } from './reports'
import { yearBefore, yearOf } from './today'
import { hiddenCount, viewableAccounts } from './visible'

const ZERO = BigInt(0)

/** A part of the ring: an account's name, or null for the rest. The shares are ratios, 0.25 for a quarter. */
export type RingPart = { name: string | null; share: number; before: number }

const shareOf = (part: bigint, whole: bigint) => (whole === ZERO ? 0 : Number(part) / Number(whole))
const totalOf = (rows: { amount: bigint }[]) => rows.reduce((sum, { amount }) => sum + amount, ZERO)

/** The three largest expense accounts and the rest, each with its share now and last year, and what they sum to now. */
function partsOf(now: Section<unknown>, before: Section<unknown>): { parts: RingPart[]; total: string } {
  const aboveZero = ({ rows }: Section<unknown>) =>
    rows.map(({ account, amount }) => ({ account, amount: toHundredths(amount) })).filter(({ amount }) => amount > ZERO)
  // The rows come by code and the sort keeps that order on a tie.
  const own = aboveZero(now).sort((one, other) => Number(other.amount - one.amount))
  const last = aboveZero(before)
  const [whole, lastWhole] = [totalOf(own), totalOf(last)]
  const largest = own.slice(0, 3)
  const rest = own.slice(3)
  const lastOf = (id: string) => last.find(({ account }) => account.id === id)?.amount ?? ZERO
  const lastRest = largest.reduce((left, { account }) => left - lastOf(account.id), lastWhole)
  const parts = [
    ...largest.map(({ account, amount }) => ({
      name: account.name,
      share: shareOf(amount, whole),
      before: shareOf(lastOf(account.id), lastWhole),
    })),
    ...(rest.length > 0
      ? [{ name: null, share: shareOf(totalOf(rest), whole), before: shareOf(lastRest, lastWhole) }]
      : []),
  ]
  return { parts, total: fromHundredths(whole) }
}

/**
 * The figures of the home page for a year, YYYY, each beside last year's; null for a user who may not see reports. The
 * year of `today` stops at that day and is compared with the same days; an earlier one is whole.
 */
export async function dashboardOf(taxpayer: string, year: string, today: string) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const whole = yearOf(`${year}-01-01`)
  const isCurrent = today.startsWith(year)
  const period = isCurrent ? { from: whole.from, to: today } : whole
  const lastPeriod = { from: yearBefore(period.from), to: yearBefore(period.to) }

  const [now, last] = [(await profitLoss(taxpayer, period))!, (await profitLoss(taxpayer, lastPeriod))!]
  const both = (of: (from: typeof now) => string) => ({ now: of(now), before: of(last) })

  const standing = async (day: string) =>
    new Map((await balanceSheet(taxpayer, day))!.asset.rows.map(({ account, amount }) => [account.id, amount]))
  const [cashNow, cashBefore] = [await standing(period.to), await standing(lastPeriod.to)]
  const foreign = await foreignBalances(taxpayer, period.to)
  const accounts = (await viewableAccounts(taxpayer))
    .filter(({ id, is_cash, archived_at }) => is_cash && (!archived_at || cashNow.has(id) || cashBefore.has(id)))
    .map(({ id, code, name, currency }) => ({
      id,
      code,
      name,
      now: cashNow.get(id) ?? '0.00',
      before: cashBefore.get(id) ?? '0.00',
      /** What it holds in its own currency; null for one in the currency of the books. */
      foreign: currency ? { currency, amount: foreign.get(id) ?? '0.00' } : null,
    }))

  const thisMonth = isCurrent ? Number(today.slice(5, 7)) : 12
  const months = (await byMonth(taxpayer, year, period.to))!.map((month, index) => (index < thisMonth ? month : null))
  const monthsBefore = (await byMonth(taxpayer, lastPeriod.from.slice(0, 4)))!

  return {
    period,
    lastPeriod,
    income: both(({ income }) => income.total),
    expense: both(({ expense }) => expense.total),
    result: both(({ result }) => result),
    cash: {
      accounts,
      now: sumOf(accounts.map(({ now }) => now)),
      before: sumOf(accounts.map(({ before }) => before)),
    },
    /** Twelve each. A month of this year that has not begun is null. */
    months: { now: months, before: monthsBefore },
    ring: partsOf(now.expense, last.expense),
    hidden: await hiddenCount({ taxpayer, to: period.to }),
    hiddenBefore: await hiddenCount({ taxpayer, to: lastPeriod.to }),
  }
}

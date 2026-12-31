import { fromHundredths, parseAmount, parseRate, sumOf, toHundredths, valueAt, type What } from './money'
import { exchangeAccounts, type AccountType } from './standard-chart'

/** An account of the journal form. `currency` is null for one in the currency of the books. */
export type FormAccount = {
  id: string
  code: string
  name: string
  archived: boolean
  type: AccountType
  isCash: boolean
  currency: string | null
}
/** What the row under a line on an account in another currency holds, as it is typed. */
export type ForeignFields = { what: What; amount: string; rate: string; day: string }
export type FilledLine = {
  account: string
  debit: string
  credit: string
  memo: string
  asset: string
  foreign: ForeignFields
  /** The amount the button put into this line. */
  put?: string
  /** Set on a line that the button added: the amount and the account it gave it. */
  added?: { amount: string; account: string }
}

export const noForeign: ForeignFields = { what: 'bought', amount: '', rate: '', day: '' }

const currencyOf = (accounts: FormAccount[], id: string) => accounts.find((one) => one.id === id)?.currency ?? null
const amountOf = ({ debit, credit }: FilledLine) => debit || credit
const isOf = (account: FormAccount | undefined, { code, type }: (typeof exchangeAccounts)[number]) =>
  account?.code === code && account.type === type

/** Whether the value of a line comes from the button: its money is moved in or goes out. */
export const needsValue = ({ account, foreign }: FilledLine, accounts: FormAccount[]) =>
  currencyOf(accounts, account) !== null && foreign.what !== 'bought'

/**
 * A line after somebody changed something in it. Debit and credit of foreign money are never typed: those of a purchase
 * follow its amount and rate, and those of any other line are empty until the button is pressed again.
 */
export function changed<L extends FilledLine>(line: L, change: Partial<L>, accounts: FormAccount[]): L {
  const next = { ...line, ...change }
  const { what, amount, rate } = next.foreign
  if (currencyOf(accounts, next.account) === null)
    return currencyOf(accounts, line.account) === null ? next : { ...next, debit: '', credit: '' }
  if (what === 'bought') {
    const [read, readRate] = [parseAmount(amount), parseRate(rate)]
    return { ...next, debit: (read && readRate && valueAt(read, readRate)) ?? '', credit: '' }
  }
  const isSame = next.account === line.account && what === line.foreign.what && amount === line.foreign.amount
  return isSame ? next : { ...next, debit: '', credit: '' }
}

/** Marks what the button counts as its own in an entry that is opened to be changed. */
export function opened<L extends FilledLine>(lines: L[], accounts: FormAccount[]): L[] {
  const accountOf = ({ account }: L) => accounts.find(({ id }) => id === account)
  const onExchange = lines.filter((line) => exchangeAccounts.some((one) => isOf(accountOf(line), one)))
  if (onExchange.length > 0)
    return onExchange.length > 1
      ? lines
      : lines.map((line) =>
          line === onExchange[0] ? { ...line, added: { amount: amountOf(line), account: line.account } } : line
        )
  const expenses = lines.filter((line) => accountOf(line)?.type === 'expense')
  // Where the person typed another amount too, a fee is a fee.
  const isFilled = expenses.length === 1 && lines.every((line) => line === expenses[0] || needsValue(line, accounts))
  return isFilled ? lines.map((line) => (line === expenses[0] ? { ...line, put: amountOf(line) } : line)) : lines
}

/**
 * Puts the values of the button into their lines, one for each line or null, and then what debits and credits differ by:
 * into the one line that has an account and no amount, or into a line for the gain or the loss, which `newLine` begins.
 * What it filled in the last time is taken back first, unless somebody changed the amount since. A cash account without
 * an amount stops it: only the person knows what the bank received; so does an amount that cannot be read, which would
 * count as nothing.
 */
export function fillIn<L extends FilledLine>(
  lines: L[],
  values: (string | null)[],
  accounts: FormAccount[],
  newLine: () => L
): L[] {
  const isCash = ({ account }: L) => accounts.some(({ id, isCash }) => id === account && isCash)
  // A line on a cash account is never the button's own: what stands there is what the person says it received.
  const isOwn = (line: L) => !isCash(line) && line.added !== undefined && line.added.amount === amountOf(line)
  const valued = lines.map((line, index): L => {
    const value = values[index]
    if (value) return line.foreign.what === 'moved' ? { ...line, debit: value } : { ...line, credit: value }
    const isTakenBack = isOwn(line) || (!isCash(line) && line.put !== undefined && line.put === amountOf(line))
    return isTakenBack ? { ...line, debit: '', credit: '', put: undefined } : line
  })
  // The added line leaves only when nothing goes there any more, so that its account and its memo are kept.
  const own = lines.findIndex(isOwn)
  const others = valued.filter((_, index) => index !== own)
  const isUnread = (typed: string) => typed.trim() !== '' && parseAmount(typed) === null
  if (others.some(({ debit, credit }) => isUnread(debit) || isUnread(credit))) return others

  const total = (side: 'debit' | 'credit') => sumOf(others.map((line) => parseAmount(line[side]) ?? '0'))
  const difference = toHundredths(total('debit')) - toHundredths(total('credit'))
  const open = others.filter((line) => line.account && !line.debit.trim() && !line.credit.trim())
  if (difference === BigInt(0) || open.some(isCash)) return others

  const [side, amount] =
    difference > BigInt(0)
      ? (['credit', fromHundredths(difference)] as const)
      : (['debit', fromHundredths(-difference)] as const)
  if (open.length === 1)
    return others.map((line) => (line === open[0] ? { ...line, [side]: amount, put: amount } : line))

  const [gain, loss] = exchangeAccounts
  const found = accounts.find((account) => !account.archived && isOf(account, side === 'credit' ? gain : loss))
  const last = own < 0 ? undefined : valued[own]
  const isKept = last && last.account !== last.added!.account
  const account = isKept ? last.account : (found?.id ?? '')
  const line = {
    ...(last ?? newLine()),
    account,
    ...(last && account !== last.account && { asset: '' }),
    [side]: amount,
    added: { amount, account: isKept ? last.added!.account : account },
  }
  return own < 0 ? [...others, line] : others.toSpliced(own, 0, line)
}

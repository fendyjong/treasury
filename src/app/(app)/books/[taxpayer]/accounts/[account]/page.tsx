import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { GrantForm } from '@/components/ui/grant-form'
import { GrantList } from '@/components/ui/grant-list'
import { ClosedInto, Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { StatBoxes } from '@/components/ui/stat-boxes'
import { can, requireUser } from '@/modules/access/check'
import { grantFormData } from '@/modules/access/grant-form-data'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { numberFormat } from '@/modules/assets/assets'
import { accountOf, ledgerOf, ledgerTotals, recordOf } from '@/modules/books/accounts'
import {
  changeAccount,
  giveAccountAccess,
  removeAccount,
  setPrivate,
  takeBackAccountGrant,
  unarchiveAccount,
} from '@/modules/books/actions'
import { percentFormat, periodBefore, statOf } from '@/modules/books/compare'
import { ChangeAccountForm } from '@/modules/books/components/account-form'
import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
import { PrivateForm } from '@/modules/books/components/private-form'
import { RemoveAccountForm } from '@/modules/books/components/remove-account-form'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat, sumOf } from '@/modules/books/money'
import { heldOn, type Purchase } from '@/modules/books/purchases'
import { periodOf } from '@/modules/books/today'
import { hiddenCount, resourceOf, type Account } from '@/modules/books/visible'
import { getLocale, getTranslations } from 'next-intl/server'

type Show = (amount: string) => string

/** What an account in another currency still holds, purchase by purchase, with its foreign balance. */
async function Held({ purchases, currency, show }: { purchases: Purchase[]; currency: string; show: Show }) {
  const t = await getTranslations('books')
  const locale = await getLocale()
  const showForeign = amountFormat(locale, currency)
  const rateOf = numberFormat(locale)

  return (
    <div className="space-y-2">
      <Subheading>{t('accounts.held')}</Subheading>
      <Table dense>
        <TableHead>
          <TableRow>
            <TableHeader className="max-sm:hidden">{t('accounts.boughtOn')}</TableHeader>
            <TableHeader className="text-right">{currency}</TableHeader>
            <TableHeader className="text-right max-sm:hidden">{t('accounts.rate')}</TableHeader>
            <TableHeader className="text-right">{t('accounts.value')}</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {purchases.map(({ day, amount, rate, value }, index) => (
            <TableRow key={index}>
              <TableCell className="max-sm:hidden">{day}</TableCell>
              <TableCell className="text-right tabular-nums">
                {showForeign(amount)}
                <div className="text-zinc-500 sm:hidden dark:text-zinc-400">
                  <div>{day}</div>
                  <div>
                    {t('accounts.rate')} {rateOf(rate)}
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums max-sm:hidden">{rateOf(rate)}</TableCell>
              <TableCell className="text-right tabular-nums">{show(value)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="font-semibold">
            <TableCell className="max-sm:hidden">{t('report.total')}</TableCell>
            <TableCell className="text-right tabular-nums">
              <div className="sm:hidden">{t('report.total')}</div>
              {showForeign(sumOf(purchases.map(({ amount }) => amount)))}
            </TableCell>
            <TableCell className="max-sm:hidden" />
            <TableCell className="text-right tabular-nums">
              {show(sumOf(purchases.map(({ value }) => value)))}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )
}

/** Who else may use the account, for a user who gives access to it. */
async function Access({ account }: { account: Account }) {
  const record = recordOf(account)
  // The taxpayer stored on the account, which the grants cannot check.
  if (!(await mayGive(account.taxpayer_id, record))) return null
  const t = await getTranslations('access.grants')
  const grants = await grantsOf(account.taxpayer_id, record)
  const { users, groups } = await grantFormData(account.taxpayer_id, record)
  const hidden = { taxpayer: account.taxpayer_id, account: account.id }

  return (
    <section className="space-y-6">
      <Subheading>{t('title')}</Subheading>
      <GrantList grants={grants} action={takeBackAccountGrant} hidden={hidden} />
      <Subheading>{t('give')}</Subheading>
      <GrantForm users={users} groups={groups} action={giveAccountAccess} hidden={hidden} />
    </section>
  )
}

type Props = { params: Promise<{ taxpayer: string; account: string }>; searchParams: Promise<Address> }

export default async function AccountPage({ params, searchParams }: Props) {
  const user = await requireUser()
  const { taxpayer, account: id } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  const account = await accountOf(taxpayer, id)
  if (!account) return <Denied />

  const t = await getTranslations('books')
  const address = await searchParams
  const period = periodOf(address)
  const page = pageOf(address)
  const { lines, more } = await ledgerOf(account, period, page)
  const maySeeEntries = await can('books.entry.view', { taxpayer })
  const locale = await getLocale()
  const show = amountFormat(locale, books.currency)
  const percent = percentFormat(locale)
  const totals = await ledgerTotals(account, period)
  const lastPeriod = periodBefore(period)
  const last = lastPeriod && (await ledgerTotals(account, lastPeriod))
  const stats =
    totals &&
    (
      [
        ['stat.balanceStart', 'start'],
        ['stat.added', 'added'],
        ['stat.takenOff', 'takenOff'],
        ['stat.balanceEnd', 'end'],
      ] as const
    ).map(([label, key]) => statOf({ label: t(label), now: totals[key], before: last?.[key] }, show, percent))
  const { code, name, type, is_cash, flow, owner_user_id, archived_at, currency } = account
  const purchases = await heldOn(account, period.to)
  const showForeign = currency ? amountFormat(locale, currency) : null
  const archived = archived_at !== null
  // The balance rests on everything before, so what is hidden is counted from the beginning.
  const hidden = is_cash ? 0 : await hiddenCount({ taxpayer, account: id, to: period.to })

  return (
    <>
      <PageHeader title={`${code} ${name}: ${books.name}`} />
      <div className="mt-8 space-y-10">
        <ClosedInto closed={books.closed} />
        <Text>
          {t('accounts.type')}: {t(`type.${type}`)}
          {is_cash && ` · ${t('accounts.isCash')}`}
          {currency && ` · ${currency}`} {archived && <Badge>{t('accounts.archived')}</Badge>}
        </Text>

        <section className="space-y-6">
          <PeriodForm {...period} />
          {stats && <StatBoxes stats={stats} />}
          {!is_cash && lastPeriod && (
            <HiddenBefore count={await hiddenCount({ taxpayer, account: id, to: lastPeriod.to })} />
          )}
          <Hidden count={hidden} />
          {purchases && currency && <Held purchases={purchases} currency={currency} show={show} />}
          {lines.length === 0 && hidden === 0 && <Text>{t('journal.empty')}</Text>}
          {lines.length > 0 && (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>{t('entry.number')}</TableHeader>
                  <TableHeader>{t('entry.date')}</TableHeader>
                  <TableHeader>{t('entry.description')}</TableHeader>
                  <TableHeader>{t('entry.memo')}</TableHeader>
                  <TableHeader className="text-right">{t('entry.debit')}</TableHeader>
                  <TableHeader className="text-right">{t('entry.credit')}</TableHeader>
                  {showForeign && <TableHeader className="text-right">{currency}</TableHeader>}
                  <TableHeader className="text-right">{t('accounts.balance')}</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {lines.map(
                  ({ id, entry, number, date, description, memo, debit, credit, foreign, balance, visible }) => (
                    <TableRow key={id}>
                      <TableCell>
                        {visible && maySeeEntries ? (
                          <TextLink href={`/books/${taxpayer}/entries/${entry}`}>{number}</TextLink>
                        ) : (
                          number
                        )}
                      </TableCell>
                      <TableCell>{date}</TableCell>
                      <TableCell className="whitespace-normal">{description}</TableCell>
                      <TableCell className="whitespace-normal">{memo}</TableCell>
                      <TableCell className="text-right tabular-nums">{debit !== '0.00' && show(debit)}</TableCell>
                      <TableCell className="text-right tabular-nums">{credit !== '0.00' && show(credit)}</TableCell>
                      {showForeign && (
                        <TableCell className="text-right tabular-nums">{foreign && showForeign(foreign)}</TableCell>
                      )}
                      <TableCell className="text-right tabular-nums">{show(balance)}</TableCell>
                    </TableRow>
                  )
                )}
              </TableBody>
            </Table>
          )}
          <Pager {...period} page={page} more={more} />
        </section>

        {!books.closed && (await can('books.account.edit', resourceOf(account))) && (
          <ChangeAccountForm
            action={changeAccount}
            taxpayer={taxpayer}
            account={{ id, code, name, ...(!is_cash && { flow }) }}
          />
        )}
        {owner_user_id === user.id && (!books.closed || account.private) && (
          <PrivateForm action={setPrivate} taxpayer={taxpayer} account={id} isPrivate={account.private} />
        )}
        {!books.closed && (await can('books.account.delete', resourceOf(account))) && (
          <RemoveAccountForm
            action={archived ? unarchiveAccount : removeAccount}
            taxpayer={taxpayer}
            account={id}
            archived={archived}
          />
        )}
        <Access account={account} />
      </div>
    </>
  )
}

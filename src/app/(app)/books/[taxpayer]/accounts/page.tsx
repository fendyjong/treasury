import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { ClosedInto, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { newOwners, ownerless } from '@/modules/books/accounts'
import { addAccount, giveAccount } from '@/modules/books/actions'
import { AddAccountForm } from '@/modules/books/components/account-form'
import { GiveAccountForm } from '@/modules/books/components/give-account-form'
import { booksOf } from '@/modules/books/ledger'
import { viewableAccounts } from '@/modules/books/visible'
import { getTranslations } from 'next-intl/server'

export default async function AccountsPage({ params }: { params: Promise<{ taxpayer: string }> }) {
  const user = await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  const accounts = await viewableAccounts(taxpayer)
  const mayAdd = !books.closed && (await can('books.account.create', { taxpayer }))
  if (accounts.length === 0 && !mayAdd) return <Denied />
  const left = await ownerless(taxpayer)
  const users = left.length > 0 ? await newOwners(taxpayer) : []

  const t = await getTranslations('books')
  const { keeperId, keeperName } = books
  const owners = [
    { id: keeperId, name: keeperName },
    ...(user.id === keeperId ? [] : [{ id: user.id, name: user.displayName }]),
  ]

  return (
    <>
      <PageHeader title={`${t('accounts.title')}: ${books.name}`} />
      <div className="mt-8 space-y-10">
        <ClosedInto closed={books.closed} />
        {accounts.length > 0 && (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('accounts.code')}</TableHeader>
                <TableHeader>{t('accounts.name')}</TableHeader>
                <TableHeader>{t('accounts.type')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {accounts.map(({ id, code, name, type, is_cash, currency, archived_at, ...account }) => (
                <TableRow key={id}>
                  <TableCell>{code}</TableCell>
                  <TableCell className="whitespace-normal">
                    <TextLink href={`/books/${taxpayer}/accounts/${id}`}>{name}</TextLink>{' '}
                    {account.private && <Badge>{t('accounts.private')}</Badge>}{' '}
                    {archived_at && <Badge>{t('accounts.archived')}</Badge>}
                  </TableCell>
                  <TableCell>
                    {t(`type.${type}`)}
                    {is_cash && ` · ${t('accounts.isCash')}`}
                    {currency && ` · ${currency}`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {left.length > 0 && (
          <section className="space-y-4">
            <Subheading>{t('accounts.give.title')}</Subheading>
            <Text>{t('accounts.give.hint')}</Text>
            <ul className="space-y-8">
              {left.map(({ owner, ...account }) => (
                <li key={account.id} className="space-y-2">
                  <Text>
                    <Strong>{`${account.code} ${account.name}`}</Strong> · {t('accounts.give.owner', { name: owner })}
                  </Text>
                  <GiveAccountForm action={giveAccount} taxpayer={taxpayer} account={account} users={users} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {mayAdd && (
          <section className="space-y-4">
            <Subheading>{t('accounts.add')}</Subheading>
            <AddAccountForm action={addAccount} taxpayer={taxpayer} owners={owners} />
          </section>
        )}
      </div>
    </>
  )
}

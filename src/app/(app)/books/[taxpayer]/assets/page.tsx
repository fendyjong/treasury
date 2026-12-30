import { Badge } from '@/components/catalyst/badge'
import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Subheading } from '@/components/catalyst/heading'
import { Input } from '@/components/catalyst/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { StatBoxes } from '@/components/ui/stat-boxes'
import { requireUser } from '@/modules/access/check'
import { assetList, listYear } from '@/modules/assets/asset-list'
import { labelOf, numberFormat, ownerOf } from '@/modules/assets/assets'
import { countFormat, percentFormat, statOf } from '@/modules/books/compare'
import type { Address } from '@/modules/books/components/period-form'
import { amountFormat } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { getLocale, getTranslations } from 'next-intl/server'

type Amounts = NonNullable<Awaited<ReturnType<typeof assetList>>['amounts']>
type ListProps = Omit<Amounts, 'hidden'> & { taxpayer: string; year: string; currency: string; isEmpty: boolean }

/** The rows of the list. `isEmpty` says that the taxpayer has no asset at all. */
async function AssetTable({ rows, unnamed, total, taxpayer, year, currency, isEmpty }: ListProps) {
  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const inLocale = numberFormat(locale)
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const between = 'whitespace-normal'
  const figure = 'text-right tabular-nums'

  return (
    <Table dense>
      <TableHead>
        <TableRow>
          <TableHeader>{t('field.name')}</TableHeader>
          <TableHeader>{t('field.group')}</TableHeader>
          <TableHeader>{t('field.year')}</TableHeader>
          <TableHeader className="text-right">{t('cost')}</TableHeader>
          <TableHeader className="text-right">{t('assessed')}</TableHeader>
          <TableHeader>{t('field.documentType')}</TableHeader>
          <TableHeader>{t('field.documentNumber')}</TableHeader>
          <TableHeader>{t('field.quantity')}</TableHeader>
          <TableHeader>{t('field.country')}</TableHeader>
          <TableHeader>{t('field.notes')}</TableHeader>
          <TableHeader className="text-right">{t('amount')}</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {isEmpty && (
          <TableRow>
            <TableCell colSpan={11}>{t('none')}</TableCell>
          </TableRow>
        )}
        {rows.map(({ id, record, cost, amount, sold }) => (
          <TableRow key={id}>
            <TableCell className={between}>
              <TextLink href={`/books/${taxpayer}/assets/${id}`}>{record?.name ?? t('unreadable', { id })}</TextLink>
            </TableCell>
            <TableCell className={between}>{record?.group}</TableCell>
            <TableCell>{record?.year}</TableCell>
            <TableCell className={figure}>{show(cost)}</TableCell>
            <TableCell className={figure}>{record?.assessed[year] && show(record.assessed[year])}</TableCell>
            <TableCell className={between}>{record?.documentType}</TableCell>
            <TableCell className={between}>{record?.documentNumber}</TableCell>
            <TableCell>
              {record?.quantity && inLocale(record.quantity)} {record?.unit}
            </TableCell>
            <TableCell>{record?.country && countries.of(record.country)}</TableCell>
            <TableCell className={between}>{record?.notes}</TableCell>
            <TableCell className={figure}>
              {sold && <Badge>{t('sold', { year: sold })}</Badge>} {show(amount)}
            </TableCell>
          </TableRow>
        ))}
        {unnamed.map(({ id, code, name, amount }) => (
          <TableRow key={id}>
            <TableCell colSpan={3} className={between}>
              {t('unnamed', { account: `${code} ${name}` })}
            </TableCell>
            <TableCell className={figure}>{show(amount)}</TableCell>
            <TableCell colSpan={6} />
            <TableCell className={figure}>{show(amount)}</TableCell>
          </TableRow>
        ))}
        <TableRow>
          <TableCell colSpan={3}>
            <Strong>{tBooks('report.total')}</Strong>
          </TableCell>
          <TableCell className={figure}>
            <Strong>{show(total.cost)}</Strong>
          </TableCell>
          <TableCell colSpan={6} />
          <TableCell className={figure}>
            <Strong>{show(total.amount)}</Strong>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}

/** The boxes above the list. `last` is the list of the year before. */
async function Overview({ now, last, currency }: { now: Amounts; last: Amounts | null; currency: string }) {
  const t = await getTranslations('books')
  const locale = await getLocale()
  const percent = percentFormat(locale)
  const stats = [
    // The named assets: what no asset was named for is in the cost and not in the number.
    statOf(
      { label: t('stat.assets'), now: String(now.rows.length), before: last ? String(last.rows.length) : undefined },
      countFormat(locale),
      percent
    ),
    statOf(
      { label: t('stat.atCost'), now: now.total.cost, before: last?.total.cost },
      amountFormat(locale, currency),
      percent
    ),
  ]

  return (
    <>
      <StatBoxes stats={stats} />
      <HiddenBefore count={last?.hidden ?? 0} />
    </>
  )
}

type Props = { params: Promise<{ taxpayer: string }>; searchParams: Promise<Address> }

export default async function AssetListPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const owner = await ownerOf(taxpayer)
  if (!owner) return <Denied />
  const { name, currency, zone } = owner
  if (!currency) return <NotOpened />

  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const day = today(zone)
  const year = listYear((await searchParams).year, day)
  const { amounts, others } = await assetList(taxpayer, year)
  // Not through `listYear`, which would answer another year than the one before 1900.
  const last = amounts && (await assetList(taxpayer, String(Number(year) - 1))).amounts
  const isEmpty = others.length === 0 && !amounts?.rows.length

  return (
    <>
      <PageHeader title={`${t('title')}: ${name}`} />
      <div className="mt-8 space-y-8">
        {/* The key puts the year of a new address into the field. */}
        <form key={year} className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{t('year')}</Label>
            <Input name="year" type="number" min={1900} max={Number(day.slice(0, 4))} defaultValue={year} />
          </Field>
          <Button type="submit" outline>
            {tBooks('list.show')}
          </Button>
        </form>
        {amounts ? (
          <>
            <Overview now={amounts} last={last} currency={currency} />
            <AssetTable {...amounts} taxpayer={taxpayer} year={year} currency={currency} isEmpty={isEmpty} />
            <Hidden count={amounts.hidden} />
          </>
        ) : (
          <Text>{t('amountsHidden')}</Text>
        )}
        {!amounts && isEmpty && <Text>{t('none')}</Text>}
        <Text>{t('asToday')}</Text>
        {others.length > 0 && (
          <section className="space-y-4">
            <Subheading>{t('others')}</Subheading>
            <ul className="space-y-2">
              {others.map((asset) => (
                <li key={asset.id}>
                  <Text>
                    <TextLink href={`/books/${taxpayer}/assets/${asset.id}`}>{labelOf(asset, t)}</TextLink>
                  </Text>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}

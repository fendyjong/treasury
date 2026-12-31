import { Badge } from '@/components/catalyst/badge'
import { DescriptionDetails, DescriptionList, DescriptionTerm } from '@/components/catalyst/description-list'
import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { FileList } from '@/components/ui/file-list'
import { FormError } from '@/components/ui/form-error'
import { Hidden, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { saveAsset } from '@/modules/assets/actions'
import { assetLines, hiddenAmong, paymentsAmong, standingAt, type AssetLine } from '@/modules/assets/amounts'
import {
  assetOf,
  assetsOf,
  numberFormat,
  ownerOf,
  textFields,
  type AssetRecord,
  type TextField,
} from '@/modules/assets/assets'
import { AssetForm } from '@/modules/assets/components/asset-form'
import { canAsk } from '@/modules/assistant/settings'
import { amountFormat } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { deleteFile, uploadFile } from '@/modules/files/file-actions'
import { filesOf } from '@/modules/files/files'
import { getLocale, getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'

/** The filled fields of a record, each under its label and as it is read, assessed values by year. */
async function shownFields(record: AssetRecord | null, currency: string) {
  const t = await getTranslations('assets')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const textOf = (field: TextField, value: string) => {
    if (field === 'quantity') return numberFormat(locale)(value)
    return field === 'country' ? countries.of(value)! : value
  }
  if (!record) return new Map<string, string>()
  return new Map([
    ...textFields.flatMap((field): [string, string][] => {
      const value = record[field]
      return value === null ? [] : [[t(`field.${field}`), textOf(field, value)]]
    }),
    ...Object.entries(record.assessed).map(([year, amount]): [string, string] => [
      `${t('assessed')} ${year}`,
      show(amount),
    ]),
  ])
}

type VersionProps = { record: AssetRecord | null; before: AssetRecord | null; currency: string }

/** What a version changed, or all it says when the version before it cannot be read. */
async function Changes({ record, before, currency }: VersionProps) {
  if (!record) return null
  const now = await shownFields(record, currency)
  const then = await shownFields(before, currency)
  const labels = [...new Set([...then.keys(), ...now.keys()])].filter((label) => now.get(label) !== then.get(label))

  return (
    <DescriptionList>
      {labels.map((label) => (
        <div key={label} className="contents">
          <DescriptionTerm>{label}</DescriptionTerm>
          <DescriptionDetails className="whitespace-pre-line">
            {before && `${then.get(label) ?? '–'} → `}
            {now.get(label) ?? '–'}
          </DescriptionDetails>
        </div>
      ))}
    </DescriptionList>
  )
}

type Books = { id: string; name: string }

/** The name of whose books an asset was or is in, as a link to its page there for whoever may view it. */
async function BooksLink({ books, asset, children }: { books: Books; asset: string; children: ReactNode }) {
  if (!(await can('assets.asset.view', { taxpayer: books.id }))) return children
  return <TextLink href={`/books/${books.id}/assets/${asset}`}>{children}</TextLink>
}

/** What a version that is a pass says in place of changes. */
async function Passed({ asset, passed }: { asset: string; passed: { from: Books; to: Books; on: string } }) {
  const t = await getTranslations('assets')
  const { from, to, on } = passed
  return (
    <Text>
      {t.rich('passedFrom', {
        from: from.name,
        to: to.name,
        date: on,
        old: (name) => (
          <BooksLink books={from} asset={asset}>
            {name}
          </BooksLink>
        ),
        new: (name) => (
          <BooksLink books={to} asset={asset}>
            {name}
          </BooksLink>
        ),
      })}
    </Text>
  )
}

type PaymentsProps = { payments: AssetLine[]; taxpayer: string; currency: string; zone: string; ask: boolean }

async function Payments({ payments, taxpayer, currency, zone, ask }: PaymentsProps) {
  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books.entry')
  const show = amountFormat(await getLocale(), currency)
  if (payments.length === 0) return <Text>{t('noPayments')}</Text>
  const withFiles = await Promise.all(
    payments.map(async (payment) => ({ ...payment, files: await filesOf('books.entry', payment.entry) }))
  )

  return (
    <ul className="space-y-6">
      {withFiles.map(({ entry, date, amount, description, memo, files }, position) => (
        <li key={position} className="space-y-2">
          <DescriptionList>
            <DescriptionTerm>{tBooks('date')}</DescriptionTerm>
            <DescriptionDetails>{date}</DescriptionDetails>
            <DescriptionTerm>{t('paid')}</DescriptionTerm>
            <DescriptionDetails className="tabular-nums">{show(amount)}</DescriptionDetails>
            <DescriptionTerm>{tBooks('description')}</DescriptionTerm>
            <DescriptionDetails>
              <TextLink href={`/books/${taxpayer}/entries/${entry}`}>{description}</TextLink>
            </DescriptionDetails>
            {memo && (
              <>
                <DescriptionTerm>{tBooks('memo')}</DescriptionTerm>
                <DescriptionDetails>{memo}</DescriptionDetails>
              </>
            )}
          </DescriptionList>
          {files.length > 0 && <FileList files={files} kind="books.entry" record={entry} timeZone={zone} ask={ask} />}
        </li>
      ))}
    </ul>
  )
}

/** The record as the form takes it: a text for each field, with the numbers as they can be typed. */
function typedValues({ assessed, ...texts }: AssetRecord, inLocale: (stored: string) => string) {
  const values = Object.fromEntries(textFields.map((field) => [field, texts[field] ?? ''])) as Record<TextField, string>
  return {
    ...values,
    quantity: inLocale(values.quantity),
    assessed: Object.fromEntries(Object.entries(assessed).map(([year, amount]) => [year, inLocale(amount)])),
  }
}

export default async function AssetPage({ params }: { params: Promise<{ taxpayer: string; asset: string }> }) {
  const user = await requireUser()
  const { taxpayer, asset: id } = await params
  const owner = await ownerOf(taxpayer)
  if (!owner) return <Denied />
  const { currency, zone } = owner
  if (!currency) return <NotOpened />
  const asset = await assetOf(taxpayer, id)
  if (!asset) return <Denied />

  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
  const day = today(zone)
  const ask = await canAsk(user)
  const { record, version, versions, broken, passed } = asset
  const mayEdit = !passed && (await can('assets.asset.edit', { taxpayer }))
  const others = (await assetsOf(taxpayer)).filter((other) => other.id !== id)
  const valuesOf = (field: 'group' | 'status') => [...new Set(others.flatMap(({ record }) => record?.[field] ?? []))]

  const seesCost = await can('books.report.view', { taxpayer })
  const seesPayments = await can('books.entry.view', { taxpayer })
  const lines = ((await assetLines(taxpayer)) ?? []).filter(({ asset }) => asset === id)
  // The lines of the day it went take the cost off, which is no sale.
  const standing = standingAt(passed ? lines.filter(({ date }) => date < passed.on) : lines, day)
  const hidden = <Hidden count={await hiddenAmong(taxpayer, { asset: id })} />
  // The rule of the field lets through nothing that an address would need to escape.
  const map = record?.place && (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${record.place}`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-zinc-950 underline dark:text-white"
    >
      {t('openMap')}
    </a>
  )

  return (
    <>
      <PageHeader title={record?.name ?? t('unreadable', { id })} />
      <div className="mt-8 space-y-10">
        {passed && (
          <Text>
            {t.rich('passedTo', {
              name: passed.to.name,
              date: passed.on,
              books: (name) => (
                <BooksLink books={passed.to} asset={id}>
                  {name}
                </BooksLink>
              ),
            })}
          </Text>
        )}
        <section className="space-y-4">
          <Subheading>{t('title')}</Subheading>
          {record && mayEdit && (
            <AssetForm
              key={version}
              action={saveAsset}
              asset={id}
              version={version}
              values={typedValues(record, numberFormat(locale))}
              groups={valuesOf('group')}
              statuses={valuesOf('status')}
              currentYear={Number(day.slice(0, 4))}
            />
          )}
          {mayEdit && map && (
            <Text>
              {record?.place} {map}
            </Text>
          )}
          {record && !mayEdit && (
            <DescriptionList>
              {[...(await shownFields(record, currency))].map(([label, value]) => (
                <div key={label} className="contents">
                  <DescriptionTerm>{label}</DescriptionTerm>
                  <DescriptionDetails className="whitespace-pre-line">
                    {value} {label === t('field.place') && map}
                  </DescriptionDetails>
                </div>
              ))}
            </DescriptionList>
          )}
        </section>

        {!seesCost && !seesPayments && <Text>{t('amountsHidden')}</Text>}
        {(seesCost || seesPayments) && (
          <>
            <section className="space-y-4">
              {seesCost ? (
                <>
                  <Subheading>{t('cost')}</Subheading>
                  <Text>
                    <Strong>{show(standing.is === 'none' ? '0.00' : standing.cost)}</Strong>{' '}
                    {standing.is === 'sold' && <Badge>{t('sold', { year: standing.year })}</Badge>}
                  </Text>
                </>
              ) : (
                <Text>{t('amountsHidden')}</Text>
              )}
              {!seesPayments && hidden}
            </section>
            <section className="space-y-4">
              {seesPayments ? (
                <>
                  <Subheading>{t('payments')}</Subheading>
                  <Payments
                    payments={paymentsAmong(lines)}
                    taxpayer={taxpayer}
                    currency={currency}
                    zone={zone}
                    ask={ask}
                  />
                </>
              ) : (
                <Text>{t('amountsHidden')}</Text>
              )}
              {seesPayments && hidden}
            </section>
          </>
        )}

        {/* The files went along. Whoever may view the assets of the new books finds them there. */}
        {!passed && (
          <FileList
            files={await filesOf('assets.asset', id)}
            kind="assets.asset"
            record={id}
            timeZone={zone}
            ask={ask}
            {...(mayEdit && { upload: uploadFile, remove: deleteFile })}
          />
        )}

        <section className="space-y-4">
          <Subheading>{t('history')}</Subheading>
          {broken === null ? <Text>{t('chainGood')}</Text> : <FormError text={t('chainBroken', { version: broken })} />}
          <ol className="space-y-6">
            {versions.map(({ version, savedBy, at, record, before, passed }) => (
              <li key={version} className="space-y-2">
                <Text>{tBooks('entry.version', { version, name: savedBy, when: time.format(at) })}</Text>
                {passed ? (
                  <Passed asset={id} passed={passed} />
                ) : (
                  <Changes record={record} before={before} currency={currency} />
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  )
}

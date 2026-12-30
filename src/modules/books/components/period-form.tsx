import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { TextLink } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'

export type Address = Record<string, string | string[] | undefined>

/** The page an address asks for: 1, unless it names a later one. */
export const pageOf = ({ page }: Address) =>
  typeof page === 'string' && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1

/**
 * Chooses the dates of the page it stands on, with a plain GET. `asOf` stands alone, for a balance sheet; `reports` adds
 * a choice of report, each by its value and its text, with `report` as the chosen one.
 */
export function PeriodForm(props: {
  from?: string
  to?: string
  asOf?: string
  report?: string
  reports?: { value: string; text: string }[]
}) {
  const t = useTranslations('books')
  const { from, to, asOf, report, reports } = props
  const days =
    asOf === undefined
      ? [
          { name: 'from', label: t('journal.from'), day: from },
          { name: 'to', label: t('journal.to'), day: to },
        ]
      : [{ name: 'asOf', label: t('report.asOf'), day: asOf }]

  return (
    // The key puts the days of a new address into the fields.
    <form key={[report, from, to, asOf].join()} className="flex flex-wrap items-end gap-4">
      {reports && (
        <Field>
          <Label>{t('report.choose')}</Label>
          <Select name="report" defaultValue={report}>
            {reports.map(({ value, text }) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {days.map(({ name, label, day }) => (
        <Field key={name}>
          <Label>{label}</Label>
          <Input name={name} type="date" defaultValue={day} />
        </Field>
      ))}
      <Button type="submit" outline>
        {t('list.show')}
      </Button>
    </form>
  )
}

/** The links to the page before and the page after, on the same dates. */
export function Pager({ from, to, page, more }: { from?: string; to?: string; page: number; more: boolean }) {
  const t = useTranslations('books.list')
  const linkTo = (page: number) =>
    `?${new URLSearchParams({ ...(from && { from }), ...(to && { to }), page: String(page) })}`

  return (
    <p className="flex gap-4">
      {page > 1 && <TextLink href={linkTo(page - 1)}>{t('previous')}</TextLink>}
      {more && <TextLink href={linkTo(page + 1)}>{t('next')}</TextLink>}
    </p>
  )
}

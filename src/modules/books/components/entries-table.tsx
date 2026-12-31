import { Badge } from '@/components/catalyst/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { TextLink } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'
import type { journalOf } from '../entries'

type Entries = Awaited<ReturnType<typeof journalOf>>['entries']

/** Entries of the journal of a taxpayer, each with a link to its page. */
export function EntriesTable({
  taxpayer,
  entries,
  show,
}: {
  taxpayer: string
  entries: Entries
  show: (amount: string) => string
}) {
  const t = useTranslations('books.entry')

  return (
    <Table>
      <TableHead>
        <TableRow>
          <TableHeader>{t('number')}</TableHeader>
          <TableHeader>{t('date')}</TableHeader>
          <TableHeader>{t('description')}</TableHeader>
          <TableHeader className="text-right">{t('total')}</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {entries.map(({ id, number, date, description, total, cancelled }) => (
          <TableRow key={id}>
            <TableCell>
              <TextLink href={`/books/${taxpayer}/entries/${id}`}>{number}</TextLink>
            </TableCell>
            <TableCell>{date}</TableCell>
            <TableCell className="whitespace-normal">
              {description} {cancelled && <Badge>{t('cancelled')}</Badge>}
            </TableCell>
            <TableCell className="text-right tabular-nums">{show(total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

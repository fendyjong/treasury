import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { ReminderBadge } from '@/modules/documents/components/reminder-badge'
import { documentParts, type Part } from '@/modules/documents/documents'
import { labelOf } from '@/modules/documents/kinds'
import { getTranslations } from 'next-intl/server'

/** The documents of one taxpayer or one household. */
async function Documents({ title, part, level }: { title: string; part: Part; level?: 3 }) {
  const t = await getTranslations('documents')
  const { documents, mayAdd, side } = part

  return (
    <section aria-label={title} className="space-y-4">
      <Subheading level={level}>{title}</Subheading>
      {documents.length === 0 ? (
        <Text>{t('none')}</Text>
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>{t('field.kind')}</TableHeader>
              <TableHeader>{t('field.number')}</TableHeader>
              <TableHeader>{t('field.issuedOn')}</TableHeader>
              <TableHeader>{t('field.expiresOn')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {documents.map((document) => (
              <TableRow key={document.id}>
                <TableCell className="whitespace-normal">
                  <TextLink href={`/documents/${document.id}`}>{labelOf(t, document)}</TextLink>{' '}
                  {document.old && <Badge>{t('old')}</Badge>}
                  <ReminderBadge document={document} />
                </TableCell>
                <TableCell>{document.number}</TableCell>
                <TableCell>{document.issuedOn}</TableCell>
                <TableCell>{document.expiresOn}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {mayAdd && (
        <Text>
          <TextLink href={`/documents/new?${new URLSearchParams(side)}`} aria-label={`${t('add')}: ${title}`}>
            {t('add')}
          </TextLink>
        </Text>
      )}
    </section>
  )
}

export default async function DocumentsPage() {
  await requireUser()
  const { ofHousehold, ofTaxpayers, ofOthers, hasOwnRecord } = await documentParts()
  const t = await getTranslations('documents')
  const access = await getTranslations('access')

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <Documents title={t('ofHousehold')} part={ofHousehold} />
        {!hasOwnRecord && (
          <Text>
            {t('noRecord')} <TextLink href="/households">{access('taxpayers.add')}</TextLink>
          </Text>
        )}
        {ofTaxpayers.map((part) => (
          <Documents key={new URLSearchParams(part.side).toString()} title={part.name} part={part} />
        ))}
        {ofOthers.length > 0 && (
          <section aria-label={access('grants.givenToYou')} className="space-y-6">
            <Subheading>{access('grants.givenToYou')}</Subheading>
            {ofOthers.map((part) => (
              <Documents key={new URLSearchParams(part.side).toString()} title={part.name} part={part} level={3} />
            ))}
          </section>
        )}
      </div>
    </>
  )
}

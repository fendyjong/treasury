import { Badge } from '@/components/catalyst/badge'
import { DescriptionDetails, DescriptionList, DescriptionTerm } from '@/components/catalyst/description-list'
import { Subheading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { FileList } from '@/components/ui/file-list'
import { GrantForm } from '@/components/ui/grant-form'
import { GrantList } from '@/components/ui/grant-list'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { grantFormData } from '@/modules/access/grant-form-data'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { canAsk } from '@/modules/assistant/settings'
import { giveDocumentAccess, removeDocument, saveDocument, takeBackDocumentGrant } from '@/modules/documents/actions'
import { DocumentForm } from '@/modules/documents/components/document-form'
import { ReminderBadge } from '@/modules/documents/components/reminder-badge'
import { RemoveDocumentForm } from '@/modules/documents/components/remove-document-form'
import { documentOf, givingOf, recordOf, type Document } from '@/modules/documents/documents'
import { deleteFile, uploadFile } from '@/modules/files/file-actions'
import { filesOf } from '@/modules/files/files'
import { getTranslations } from 'next-intl/server'
import { Fragment } from 'react'

/** Who else may use the document, for a user who gives access to it. */
async function Access({ document }: { document: Document }) {
  const record = await recordOf(document)
  // Whose it is comes from the stored document, which the grants cannot check.
  const of = givingOf(document)
  if (!(await mayGive(of, record))) return null
  const t = await getTranslations('access.grants')
  const grants = await grantsOf(of, record)
  const { users, groups } = await grantFormData(of, record)
  const hidden = { document: document.id }

  return (
    <section className="space-y-6">
      <Subheading>{t('title')}</Subheading>
      <GrantList grants={grants} action={takeBackDocumentGrant} hidden={hidden} />
      <Subheading>{t('give')}</Subheading>
      <GrantForm users={users} groups={groups} action={giveDocumentAccess} hidden={hidden} />
    </section>
  )
}

export default async function DocumentPage({ params }: { params: Promise<{ document: string }> }) {
  const user = await requireUser()
  const document = await documentOf((await params).document)
  if (!document) return <Denied />

  const t = await getTranslations('documents')
  const { id, whose, number, issuedOn, expiresOn, notes, old, zone, mayEdit, mayDelete } = document
  const { kind, label } = await recordOf(document)
  const known = Object.entries({ number, issuedOn, expiresOn, notes }).filter(([, value]) => value !== null)

  return (
    <>
      <PageHeader title={`${label}: ${whose}`} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Text className="empty:hidden">
            {old && <Badge>{t('old')}</Badge>}
            <ReminderBadge document={document} />
          </Text>
          <DescriptionList>
            {known.map(([field, value]) => (
              <Fragment key={field}>
                <DescriptionTerm>{t(`field.${field}`)}</DescriptionTerm>
                <DescriptionDetails className="whitespace-pre-line">{value}</DescriptionDetails>
              </Fragment>
            ))}
          </DescriptionList>
        </section>
        {mayEdit && <DocumentForm action={saveDocument} hidden={{ document: id }} label={label} document={document} />}
        <FileList
          files={await filesOf(kind, id)}
          kind={kind}
          record={id}
          timeZone={zone}
          ask={await canAsk(user)}
          {...(mayEdit && { upload: uploadFile, remove: deleteFile })}
        />
        {mayDelete && <RemoveDocumentForm action={removeDocument} document={id} />}
        <Access document={document} />
      </div>
    </>
  )
}

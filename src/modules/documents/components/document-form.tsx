'use client'

import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Textarea } from '@/components/catalyst/textarea'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { startTransition, useActionState, type FormEvent } from 'react'
import type { Answer, Document } from '../documents'
import { kinds } from '../kinds'

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  /** The document to change; or the taxpayer or the household to add one to. */
  hidden: { document: string } | { taxpayer: string } | { household: string }
  label: string
  document?: Pick<Document, 'kind' | 'name' | 'number' | 'issuedOn' | 'expiresOn' | 'notes' | 'old'>
}

/** Adds a document and goes on to its page, or changes one. */
export function DocumentForm({ action, hidden, label, document }: Props) {
  const t = useTranslations('documents')
  const access = useTranslations('access')
  const router = useRouter()
  const [answer, submit, pending] = useActionState(async (previous: Answer | null, form: FormData) => {
    const answer = await action(previous, form)
    if (answer.ok && answer.id) router.push(`/documents/${answer.id}`)
    return answer
  }, null)
  // Sent from here, because React empties a form after each action it runs itself, and a refusal keeps what was typed.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => submit(form))
  }
  const refusal =
    answer && !answer.ok
      ? answer.field
        ? t('invalid', { field: t(`field.${answer.field}`) })
        : access('denied')
      : undefined

  return (
    <form action={submit} onSubmit={onSubmit} aria-label={label} className="max-w-md space-y-6">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Field>
        <Label>{t('field.kind')}</Label>
        <Select name="kind" defaultValue={document?.kind}>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(`kind.${kind}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field>
        <Label>{t('field.name')}</Label>
        <Input name="name" defaultValue={document?.name ?? ''} autoComplete="off" />
      </Field>
      <Field>
        <Label>{t('field.number')}</Label>
        <Input name="number" defaultValue={document?.number ?? ''} autoComplete="off" />
      </Field>
      <Field>
        <Label>{t('field.issuedOn')}</Label>
        <Input name="issuedOn" type="date" defaultValue={document?.issuedOn ?? ''} />
      </Field>
      <Field>
        <Label>{t('field.expiresOn')}</Label>
        <Input name="expiresOn" type="date" defaultValue={document?.expiresOn ?? ''} />
      </Field>
      <Field>
        <Label>{t('field.notes')}</Label>
        <Textarea name="notes" defaultValue={document?.notes ?? ''} />
      </Field>
      <CheckboxField>
        <Checkbox name="old" defaultChecked={document?.old} />
        <Label>{t('field.old')}</Label>
      </CheckboxField>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
    </form>
  )
}

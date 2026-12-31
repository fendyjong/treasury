'use client'

import { Description, Field, Label } from '@/components/catalyst/fieldset'
import { Text, TextLink } from '@/components/catalyst/text'
import { Textarea } from '@/components/catalyst/textarea'
import { fileTypes, maxFileSize } from '@/components/ui/file-limits'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import * as Headless from '@headlessui/react'
import { useTranslations } from 'next-intl'
import type { Asked } from '../actions'

type Props = {
  action: (previous: Asked | null, form: FormData) => Promise<Asked>
  /** The conversation that the question goes on with; a new one without it. */
  conversation?: string
  /** A file of a record that goes with the question. Without it the user may pick one from their device. */
  kept?: { id: string; name: string }
}

/** Give it a new `key` after each stored answer: the question stays in the field otherwise. */
export function ChatForm({ action, conversation, kept }: Props) {
  const t = useTranslations('assistant')
  const tFiles = useTranslations('files')
  const ask: Props['action'] = async (previous, form) => {
    const file = form.get('file')
    if (file instanceof File) {
      // Next.js cuts a larger form off without an error.
      if (file.size > maxFileSize) return { ok: false, error: 'tooBig' }
      // A field that was left empty would arrive as a file with a name of its own.
      if (file.size === 0 && !file.name) form.delete('file')
    }
    return action(previous, form)
  }
  const { form, pending, refusal } = useFormAction(ask, ({ error }) =>
    error === 'tooBig' || error === 'wrongType' ? tFiles(error) : t(error)
  )

  return (
    <form {...form} aria-label={t('ask.label')} className="max-w-2xl space-y-6">
      {conversation !== undefined && <input type="hidden" name="conversation" value={conversation} />}
      <Field>
        <Label>{t('ask.label')}</Label>
        <Textarea name="question" rows={3} />
      </Field>
      {kept ? (
        <div className="space-y-2">
          <input type="hidden" name="kept" value={kept.id} />
          <Text className="break-words">
            {t('file.kept', { name: kept.name })}{' '}
            <TextLink href={conversation === undefined ? '/assistant' : `/assistant/${conversation}`}>
              {t('file.other')}
            </TextLink>
          </Text>
          <Text>{t('file.notice')}</Text>
        </div>
      ) : (
        <Field>
          <Label>{t('file.label')}</Label>
          {/* The kit has no field for a file. */}
          <Headless.Input
            type="file"
            name="file"
            accept={fileTypes.join(',')}
            data-slot="control"
            className="block w-full text-base/6 text-zinc-950 sm:text-sm/6 dark:text-white"
          />
          <Description>{t('file.notice')}</Description>
        </Field>
      )}
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t(pending ? 'ask.working' : 'ask.send')}</PendingButton>
    </form>
  )
}

'use client'

import { Button } from '@/components/catalyst/button'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useActionState, useState } from 'react'
import type { Answer } from '../documents'

type Props = { action: (previous: Answer | null, form: FormData) => Promise<Answer>; document: string }

/**
 * Removes a document after asking once more, and goes back to the list. It asks on the page and not in a dialog: a dialog
 * gives the focus back to the button that opened it, which is gone with the page.
 */
export function RemoveDocumentForm({ action, document }: Props) {
  const t = useTranslations('documents')
  const files = useTranslations('files')
  const access = useTranslations('access')
  const router = useRouter()
  // Null until it was first asked: only then does the button take the focus back.
  const [asking, setAsking] = useState<boolean | null>(null)
  const [answer, submit, pending] = useActionState(async (previous: Answer | null, form: FormData) => {
    const answer = await action(previous, form)
    if (answer.ok) router.push('/documents')
    return answer
  }, null)

  if (!asking)
    return (
      <Button type="button" outline autoFocus={asking === false} onClick={() => setAsking(true)}>
        {t('remove')}
      </Button>
    )
  return (
    <div className="space-y-4">
      <Text role="alert">{t('removeSure')}</Text>
      <FormError text={answer && !answer.ok ? access('denied') : undefined} />
      <div className="flex gap-2">
        {/* Hidden while the answer is awaited, and not taken away: it would take the focus when it comes back. */}
        <Button
          type="button"
          outline
          autoFocus
          className={pending ? 'invisible' : undefined}
          onClick={() => setAsking(false)}
        >
          {files('cancel')}
        </Button>
        {/* Without the other button: when that one takes this form away, the focus must not go to the heading. */}
        <form action={submit}>
          <input type="hidden" name="document" value={document} />
          <PendingButton color="red" pending={pending}>
            {t('remove')}
          </PendingButton>
        </form>
      </div>
    </div>
  )
}

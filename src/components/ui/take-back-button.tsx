'use client'

import { Button } from '@/components/catalyst/button'
import type { Result } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { FormError } from './form-error'

type Props = {
  grantId: string
  action: (previous: Result | null, form: FormData) => Promise<Result>
  /** Fields the page adds, such as the record's id. */
  hidden: Record<string, string>
  /** The button's accessible name, which says whose access it ends. */
  label?: string
}

/** Takes one grant back. */
export function TakeBackButton({ grantId, action, hidden, label }: Props) {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState(action, null)

  return (
    <form action={submit} className="space-y-2">
      {Object.entries({ ...hidden, grantId }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" outline disabled={pending} aria-label={label}>
        {t('grants.takeBack')}
      </Button>
      <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
    </form>
  )
}

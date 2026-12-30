'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { changeAuthenticator, changePassword, type AccountAnswer } from './account'
import { NewKeyFields, NewPasswordFields, type NewKey } from './setup-form'

export function PasswordForm({ username }: { username: string }) {
  const t = useTranslations('account.account')
  return (
    <AccountForm title={t('changePassword')} action={changePassword} username={username}>
      <NewPasswordFields />
    </AccountForm>
  )
}

export function AuthenticatorForm({ username, start }: { username: string; start: NewKey }) {
  const t = useTranslations('account.account')
  return (
    <AccountForm title={t('changeAuthenticator')} action={changeAuthenticator} username={username}>
      {/* A password manager fills in the present code, in its own field. */}
      <NewKeyFields start={start} autoComplete="off" />
    </AccountForm>
  )
}

type Props = {
  title: string
  action: (previous: AccountAnswer, form: FormData) => Promise<AccountAnswer>
  username: string
  children: React.ReactNode
}

/** The new values, and the present password and code that let them in. */
function AccountForm({ title, action, username, children }: Props) {
  const t = useTranslations('account.account')
  const access = useTranslations('access')
  const [answer, submit, pending] = useActionState(action, null)

  const why = (error: Extract<AccountAnswer, { ok: false }>['error']) => {
    if (error === 'wrong') return t('wrong')
    return error === 'locked' ? access('signIn.locked') : access(`setup.${error}`)
  }

  return (
    <form action={submit} aria-label={title} className="mt-4 max-w-sm space-y-6">
      {/* A saved key must not be offered again; the status stays, so a screen reader reads its text out.
          One div, so the fields leave as one piece: else the focused one is gone before PendingButton passes the focus on. */}
      {!answer?.ok && (
        <div className="space-y-6">
          {/* For the password manager. */}
          <input type="hidden" name="username" value={username} autoComplete="username" />
          <Field>
            <Label>{t('currentPassword')}</Label>
            <Input name="currentPassword" type="password" autoComplete="current-password" required />
          </Field>
          <Field>
            <Label>{t('currentCode')}</Label>
            <Input name="currentCode" inputMode="numeric" autoComplete="one-time-code" required />
          </Field>
          {children}
          <FormError text={answer?.ok === false ? why(answer.error) : undefined} />
          <PendingButton pending={pending}>{t('save')}</PendingButton>
        </div>
      )}
      <div role="status" className="empty:hidden">
        {answer?.ok && <Text>{t('saved')}</Text>}
      </div>
    </form>
  )
}

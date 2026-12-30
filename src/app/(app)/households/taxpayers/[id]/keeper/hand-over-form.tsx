'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Text } from '@/components/catalyst/text'
import { handTaxpayerOver } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'

export function HandOverForm({ taxpayer, offerOwn }: { taxpayer: string; offerOwn: boolean }) {
  const t = useTranslations('people.handOver')
  const router = useRouter()
  const { answer, typed, submit, pending } = usePeopleForm(handTaxpayerOver, ({ done }) => {
    if (done) router.push('/households/people')
  })

  return (
    <form action={submit} aria-label={t('title')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <Text>{t('hint')}</Text>
      <Field>
        <Label>{t('to')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      {offerOwn && (
        <CheckboxField>
          <Checkbox name="own" />
          <Label>{t('own')}</Label>
        </CheckboxField>
      )}
      <CheckboxField>
        <Checkbox name="confirm" />
        <Label>{t('confirm')}</Label>
      </CheckboxField>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  )
}

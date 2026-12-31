'use client'

import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { flowOfType, flows, types, type AccountType, type Flow } from '../standard-chart'
import { useFormAction, type FormAction } from './use-form-action'

function CodeAndName({ code, name }: { code?: string; name?: string }) {
  const t = useTranslations('books.accounts')

  return (
    <>
      <Field>
        <Label>{t('code')}</Label>
        <Input name="code" defaultValue={code} required />
      </Field>
      <Field>
        <Label>{t('name')}</Label>
        <Input name="name" defaultValue={name} required />
      </Field>
    </>
  )
}

function FlowField({ value, onChange }: { value: Flow; onChange: (flow: Flow) => void }) {
  const t = useTranslations('books')

  return (
    <Field>
      <Label>{t('accounts.flow')}</Label>
      <Select name="flow" value={value} onChange={(event) => onChange(event.target.value as Flow)}>
        {flows.map((flow) => (
          <option key={flow} value={flow}>
            {t(`flow.${flow}`)}
          </option>
        ))}
      </Select>
    </Field>
  )
}

type AddProps = {
  action: FormAction
  taxpayer: string
  /** Who may own a cash account, the keeper first. With one there is nothing to choose. */
  owners: { id: string; name: string }[]
}

function AddAccountFields({ action, taxpayer, owners }: AddProps) {
  const t = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action)
  const [type, setType] = useState<AccountType>('asset')
  const [flow, setFlow] = useState<Flow>(flowOfType.asset)
  const [cash, setCash] = useState(false)
  const isCash = cash && type === 'asset'

  return (
    <form {...form} aria-label={t('accounts.add')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <CodeAndName />
      <Field>
        <Label>{t('accounts.type')}</Label>
        <Select
          name="type"
          value={type}
          onChange={(event) => {
            const chosen = event.target.value as AccountType
            setType(chosen)
            setFlow(flowOfType[chosen])
          }}
        >
          {types.map((one) => (
            <option key={one} value={one}>
              {t(`type.${one}`)}
            </option>
          ))}
        </Select>
      </Field>
      {type === 'asset' && (
        <CheckboxField>
          <Checkbox name="isCash" checked={cash} onChange={setCash} />
          <Label>{t('accounts.isCash')}</Label>
        </CheckboxField>
      )}
      {!isCash && <FlowField value={flow} onChange={setFlow} />}
      {isCash && owners.length > 1 && (
        <Field>
          <Label>{t('accounts.owner')}</Label>
          <Select name="owner">
            {owners.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {isCash && (
        <Field>
          <Label>{t('open.currency')}</Label>
          <Input name="currency" maxLength={3} autoCapitalize="characters" />
        </Field>
      )}
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('accounts.add')}</PendingButton>
    </form>
  )
}

/** Adds an account. The form starts again, empty, after each one it adds; a refusal keeps what was typed. */
export function AddAccountForm({ action, ...props }: AddProps) {
  const [added, setAdded] = useState(0)
  const adding: FormAction = async (previous, form) => {
    const answer = await action(previous, form)
    if (answer.ok) setAdded((count) => count + 1)
    return answer
  }

  return <AddAccountFields key={added} action={adding} {...props} />
}

type ChangeProps = {
  action: FormAction
  taxpayer: string
  /** `flow` is absent for a cash account, which has no group. */
  account: { id: string; code: string; name: string; flow?: Flow }
}

export function ChangeAccountForm({ action, taxpayer, account }: ChangeProps) {
  const t = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action)
  const [flow, setFlow] = useState(account.flow)

  return (
    <form {...form} aria-label={`${account.code} ${account.name}`} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account.id} />
      <CodeAndName code={account.code} name={account.name} />
      {flow && <FlowField value={flow} onChange={setFlow} />}
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
    </form>
  )
}

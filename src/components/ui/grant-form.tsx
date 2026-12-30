'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField, CheckboxGroup } from '@/components/catalyst/checkbox'
import { Field, Fieldset, Label, Legend } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import type { Result } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'
import { useActionState, useId, useState } from 'react'
import { FormError } from './form-error'
import { presetActions, presets } from './grant-presets'
import { PendingButton } from './pending-button'

type Props = {
  /** The people suggested. Any other user name can be typed. */
  users: { username: string; displayName: string }[]
  groups: { heading: string; boxes: { name: string; label: string }[] }[]
  action: (previous: Result | null, form: FormData) => Promise<Result>
  /** The id of what the grant is for. For a record that is the record's own id alone: the page's action loads the rest. */
  hidden: Record<string, string>
}

const empty = { toUsername: '', endsOn: '', ticked: [] as string[] }

/** Gives a user access. The fields are kept here, because React empties a form after every answer, a refusal too. */
export function GrantForm({ users, groups, action, hidden }: Props) {
  const t = useTranslations('access')
  const suggestions = useId()
  const [fields, setFields] = useState(empty)
  const [answer, submit, pending] = useActionState(async (previous: Result | null, form: FormData) => {
    const answer = await action(previous, form)
    if (answer.ok) setFields(empty)
    return answer
  }, null)

  const change = (changed: Partial<typeof empty>) => setFields((fields) => ({ ...fields, ...changed }))
  const { ticked } = fields
  const names = groups.flatMap(({ boxes }) => boxes.map(({ name }) => name))

  return (
    <form action={submit} aria-label={t('grants.give')} className="max-w-md space-y-8">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {ticked.map((name) => (
        <input key={name} type="hidden" name="action" value={name} />
      ))}

      <Fieldset>
        <Legend>{t('grants.to')}</Legend>
        <Field className="mt-4">
          <Label>{t('grants.username')}</Label>
          <Input
            name="toUsername"
            value={fields.toUsername}
            onChange={(event) => change({ toUsername: event.target.value })}
            list={suggestions}
            autoComplete="off"
            autoCapitalize="none"
            required
          />
        </Field>
        <datalist id={suggestions}>
          {users.map(({ username, displayName }) => (
            <option key={username} value={username}>
              {displayName}
            </option>
          ))}
        </datalist>
      </Fieldset>

      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <Button key={preset} type="button" outline onClick={() => change({ ticked: presetActions(preset, names) })}>
            {t(`grants.preset.${preset}`)}
          </Button>
        ))}
      </div>

      {groups.map(({ heading, boxes }) => (
        <Fieldset key={boxes[0].name}>
          <Legend>{heading}</Legend>
          <CheckboxGroup className="mt-4">
            {boxes.map(({ name, label }) => (
              <CheckboxField key={name}>
                <Checkbox
                  checked={ticked.includes(name)}
                  onChange={(on) => change({ ticked: on ? [...ticked, name] : ticked.filter((one) => one !== name) })}
                />
                <Label>{label}</Label>
              </CheckboxField>
            ))}
          </CheckboxGroup>
        </Fieldset>
      ))}

      <Field>
        <Label>{t('grants.endsOn')}</Label>
        <Input
          name="endsOn"
          type="date"
          value={fields.endsOn}
          onChange={(event) => change({ endsOn: event.target.value })}
        />
      </Field>

      <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
      <PendingButton pending={pending}>{t('grants.save')}</PendingButton>
    </form>
  )
}

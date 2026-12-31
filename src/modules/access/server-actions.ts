'use server'

import { AccessDenied } from './check'
import { acted, type Refusing } from './guard'
import * as server from './server'

type Code = { ok: true; code: string } | Refusing

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

export async function startHouseholdFor(_: unknown, form: FormData): Promise<Code> {
  return acted(async () => {
    const [household, country] = [text(form, 'household'), text(form, 'country')]
    const [username, displayName] = [text(form, 'username'), text(form, 'displayName')]
    return { ok: true, code: await server.startFor({ household, country, username, displayName }) }
  })
}

export async function removeAdmin(_: unknown, form: FormData): Promise<{ ok: true; done: true } | Refusing> {
  return acted(async () => {
    const what = text(form, 'what')
    if (what !== 'off' && what !== 'take') throw new AccessDenied('no such step')
    await server.removeAdmin(text(form, 'user'), what)
    return { ok: true, done: true }
  })
}

export async function switchOnAgain(_: unknown, form: FormData): Promise<{ ok: true; done: true } | Refusing> {
  return acted(async () => {
    await server.switchOnAgain(text(form, 'user'))
    return { ok: true, done: true }
  })
}

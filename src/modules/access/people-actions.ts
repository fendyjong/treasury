'use server'

import { revalidatePath } from 'next/cache'
import { AccessDenied, type Refused } from './check'
import { guarded } from './guard'
import {
  makeSetupCode,
  proposeDeletion,
  proposeJoin,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, object, Refusal, withdraw, type Proposed } from './requests'
import { handOver, nameSuccessor } from './succession'

/** `error` is a key of the screen text `people`, or `denied` or `taxpayers.nameLength` of `access`. */
type Refusing = Refused | { ok: false; error: string }
type Done = { ok: true } | Refusing
type MaybeDone = Proposed | Refusing
type Code = { ok: true; code: string } | Refusing

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/**
 * Runs the body, gives a refusal its answer, and makes the pages and the bars above them anew after a change. Also when
 * the request was closed already: the page that was answered from still shows it.
 */
function acted<T extends { ok: true }>(run: () => Promise<T>): Promise<T | Refusing> {
  return guarded(async () => {
    try {
      const done = await run()
      revalidatePath('/', 'layout')
      return done
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      if (error.key === 'requests.closed') revalidatePath('/', 'layout')
      return { ok: false, error: error.key }
    }
  })
}

function needsTick(form: FormData) {
  if (!form.has('confirm')) throw new Refusal('move.confirmNeeded')
}

export async function addUser(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(() => proposeUser(text(form, 'displayName'), text(form, 'username')))
}

export async function switchUser(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    const to = text(form, 'to')
    if (to !== 'off' && to !== 'on') throw new AccessDenied('neither off nor on')
    return proposeSwitch(text(form, 'username'), to)
  })
}

export async function saveSuccessor(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await nameSuccessor(text(form, 'username'))
    return { ok: true }
  })
}

export async function deleteHousehold(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(() => proposeDeletion(text(form, 'household')))
}

export async function startOwnHousehold(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    needsTick(form)
    await startHousehold(text(form, 'name'), text(form, 'country'))
    return { ok: true }
  })
}

export async function joinHousehold(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    needsTick(form)
    return proposeJoin(text(form, 'username'))
  })
}

export async function handTaxpayerOver(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    needsTick(form)
    return handOver(text(form, 'taxpayer'), text(form, 'username'), form.has('own'))
  })
}

export async function answerRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    const given = text(form, 'answer')
    if (given !== 'approve' && given !== 'refuse') throw new AccessDenied('no answer')
    await answer(text(form, 'request'), given)
    return { ok: true }
  })
}

export async function objectToRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await object(text(form, 'request'))
    return { ok: true }
  })
}

export async function withdrawRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await withdraw(text(form, 'request'))
    return { ok: true }
  })
}

export async function makeCode(_: unknown, form: FormData): Promise<Code> {
  return acted(async () => ({ ok: true, code: await makeSetupCode(text(form, 'user')) }))
}

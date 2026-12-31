'use server'

import { AccessDenied } from './check'
import { acted, type Done, type Refusing } from './guard'
import {
  makeSetupCode,
  proposeDeletion,
  proposeJoin,
  proposeServerAdmin,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, Refusal, withdraw, type Proposed } from './requests'
import { setRole } from './roles'
import { handOver, nameSuccessor } from './succession'

type MaybeDone = Proposed | Refusing
type Code = { ok: true; code: string } | Refusing

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

function needsTick(form: FormData) {
  if (!form.has('confirm')) throw new Refusal('move.confirmNeeded')
}

export async function addUser(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(() => proposeUser(text(form, 'displayName'), text(form, 'username')))
}

export async function switchUser(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    const to = text(form, 'to')
    if (to !== 'off' && to !== 'on') throw new AccessDenied('no such change')
    return proposeSwitch(text(form, 'username'), to)
  })
}

export async function changeServerAdmin(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    const to = text(form, 'to')
    if (to !== 'name' && to !== 'take') throw new AccessDenied('no such vote')
    return proposeServerAdmin(text(form, 'username'), to)
  })
}

export async function saveSuccessor(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await nameSuccessor(text(form, 'username'))
    return { ok: true }
  })
}

export async function setRoleAction(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await setRole(text(form, 'user'), text(form, 'role'))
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

export async function withdrawRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await withdraw(text(form, 'request'))
    return { ok: true }
  })
}

export async function makeCode(_: unknown, form: FormData): Promise<Code> {
  return acted(async () => ({ ok: true, code: await makeSetupCode(text(form, 'user')) }))
}

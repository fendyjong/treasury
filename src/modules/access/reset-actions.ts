'use server'

import { redirect } from 'next/navigation'
import { acted, type Done } from './guard'
import { Refusal } from './requests'
import { approve, ask, finish, forget, refuse, stop } from './reset'

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

export type AskAnswer = { ok: false; error: string; username: string } | null
export type FinishAnswer = {
  ok: false
  error: 'ended' | 'passwordLength' | 'passwordMismatch' | 'codeWrong'
} | null

// The first three work for somebody who is signed in nowhere: the cookie of the device is all they go by.

/** `error` is a key of the screen text `account`. The new cookie makes Next.js render the page again, with the code. */
export async function askReset(_: AskAnswer, form: FormData): Promise<AskAnswer> {
  const username = field(form, 'username')
  try {
    await ask(username)
    return null
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return { ok: false, error: error.key, username }
  }
}

export async function startAgain() {
  await forget()
}

export async function finishReset(_: FinishAnswer, form: FormData): Promise<FinishAnswer> {
  const done = await finish(form)
  if (!done.ok) return done
  redirect('/')
}

export async function approveReset(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await approve(field(form, 'user'), field(form, 'code'))
    return { ok: true }
  })
}

export async function refuseReset(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await refuse(field(form, 'user'))
    return { ok: true }
  })
}

export async function stopReset(): Promise<Done> {
  return acted(async () => {
    await stop()
    return { ok: true }
  })
}

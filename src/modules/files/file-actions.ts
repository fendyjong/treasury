'use server'

import { guarded } from '@/modules/access/guard'
import { revalidatePath } from 'next/cache'
import { addFile, removeFile, type FileResult } from './files'

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Runs the action and refreshes the page, after a refusal too: that mends a list that was out of date. */
async function refreshing(run: () => Promise<FileResult>): Promise<FileResult> {
  const answer = await guarded(run)
  revalidatePath('/', 'layout')
  return answer
}

/** The two actions of `FileList`. Who may do what is decided in `files.ts`. */
export async function uploadFile(_: FileResult | null, form: FormData): Promise<FileResult> {
  return refreshing(async () => {
    const file = form.get('file')
    if (!(file instanceof File)) return { ok: false, error: 'denied' }
    return addFile(text(form, 'kind'), text(form, 'record'), file)
  })
}

export async function deleteFile(_: FileResult | null, form: FormData): Promise<FileResult> {
  return refreshing(() => removeFile(text(form, 'id')))
}

'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { Subheading } from '@/components/catalyst/heading'
import { Link } from '@/components/catalyst/link'
import { Text } from '@/components/catalyst/text'
import type { FileResult, FileRow } from '@/modules/files/files'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { fileTypes, maxFileSize } from './file-limits'
import { FormError } from './form-error'
import { PendingButton } from './pending-button'

type Action = (previous: FileResult | null, form: FormData) => Promise<FileResult>

type Props = {
  /** As `filesOf` gives them. */
  files: FileRow[]
  /** The record they belong to. */
  kind: string
  record: string
  /** The zone the days are shown in: that of the record's household. */
  timeZone: string
  /** Without the two actions the list only shows. */
  upload?: Action
  remove?: Action
  /** Links each file to a question about it: only for a user who can ask the assistant now. */
  ask?: boolean
}

const link =
  'text-base/6 text-zinc-950 underline decoration-zinc-950/50 hover:decoration-zinc-950 sm:text-sm/6 dark:text-white dark:decoration-white/50 dark:hover:decoration-white'

function useErrorText() {
  const t = useTranslations('files')
  const tAccess = useTranslations('access')
  return (error: string) => (error === 'denied' ? tAccess('denied') : t(error))
}

/** The files of one record. It is a form of its own: never put it inside another form. */
export function FileList({ files, kind, record, timeZone, upload, remove, ask }: Props) {
  const t = useTranslations('files')
  const format = useFormatter()
  const title = useId()
  const answered = useRef<string>(undefined)

  // Once the row of a file is gone with the answer to its removal, the focus that was in it or in its dialog goes to the
  // heading. A refusal takes the row away too, when somebody else has removed the file, or only the button and its dialog,
  // when the user may no longer remove files.
  useEffect(() => {
    if (!answered.current || (remove && files.some(({ id }) => id === answered.current))) return
    answered.current = undefined
    // A control outside the row keeps the focus.
    if (document.activeElement !== document.body) return
    // The dialog has just queued its own hand-back, to whatever had the focus before; this one comes after it.
    queueMicrotask(() => document.getElementById(title)?.focus())
  }, [files, remove, title])

  function sizeText(size: number) {
    const kB = Math.ceil(size / 1024)
    if (kB < 1024) return format.number(kB, { style: 'unit', unit: 'kilobyte' })
    const digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 }
    return format.number(size / 1024 / 1024, { style: 'unit', unit: 'megabyte', ...digits })
  }

  return (
    <section aria-labelledby={title} className="space-y-4">
      <Subheading id={title} tabIndex={-1}>
        {t('title')}
      </Subheading>
      {files.length === 0 ? (
        <Text>{t('none')}</Text>
      ) : (
        <ul role="list" className="divide-y divide-zinc-950/5 dark:divide-white/5">
          {files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                {/* A plain link: the kit's would ask for the file before anybody opens it. */}
                <a href={`/direct/files/${file.id}`} target="_blank" className={`${link} break-words`}>
                  {file.name}
                </a>
                <Text>
                  {sizeText(file.size)}
                  {' · '}
                  {t('addedBy', {
                    name: file.addedBy,
                    date: format.dateTime(file.addedAt, { dateStyle: 'medium', timeZone }),
                  })}
                </Text>
              </div>
              <div className="flex items-center gap-4">
                {ask && (
                  <Link href={`/assistant?file=${file.id}`} aria-label={`${t('ask')}: ${file.name}`} className={link}>
                    {t('ask')}
                  </Link>
                )}
                <a
                  href={`/direct/files/${file.id}?download`}
                  aria-label={`${t('download')}: ${file.name}`}
                  className={link}
                >
                  {t('download')}
                </a>
                {remove && <RemoveFile file={file} remove={remove} onAnswer={() => (answered.current = file.id)} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {upload && <AddFiles kind={kind} record={record} upload={upload} />}
    </section>
  )
}

type RemoveProps = { file: FileRow; remove: Action; onAnswer: () => void }

function RemoveFile({ file, remove, onAnswer }: RemoveProps) {
  const t = useTranslations('files')
  const errorText = useErrorText()
  const [asking, setAsking] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  function ask() {
    setError(undefined)
    setAsking(true)
  }

  async function send() {
    setPending(true)
    setError(undefined)
    const form = new FormData()
    form.set('id', file.id)
    try {
      const answer = await remove(null, form)
      onAnswer()
      if (answer.ok) setAsking(false)
      else setError(answer.error)
    } catch {
      setError('removeFailed')
    }
    setPending(false)
  }

  return (
    <>
      <Button type="button" outline onClick={ask} aria-label={`${t('remove')}: ${file.name}`}>
        {t('remove')}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <AlertTitle className="break-words">{t('removeSure', { name: file.name })}</AlertTitle>
        <FormError text={error && errorText(error)} />
        <AlertActions>
          <Button type="button" plain onClick={() => setAsking(false)}>
            {t('cancel')}
          </Button>
          <PendingButton type="button" color="red" pending={pending} onClick={send}>
            {t('remove')}
          </PendingButton>
        </AlertActions>
      </Alert>
    </>
  )
}

function AddFiles({ kind, record, upload }: { kind: string; record: string; upload: Action }) {
  const t = useTranslations('files')
  const errorText = useErrorText()
  const field = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState<string>()
  const [refusals, setRefusals] = useState<{ name: string; error: string }[]>([])

  /** The reason why the file was not taken, or undefined. */
  async function send(file: File) {
    if (file.size > maxFileSize) return 'tooBig'
    const form = new FormData()
    form.set('kind', kind)
    form.set('record', record)
    form.set('file', file)
    try {
      const answer = await upload(null, form)
      return answer.ok ? undefined : answer.error
    } catch {
      return 'failed'
    }
  }

  async function sendAll(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])]
    // Emptied, so that choosing the same file again counts as a change.
    event.target.value = ''
    setRefusals([])
    for (const file of chosen) {
      setSending(file.name)
      const error = await send(file)
      if (error) setRefusals((before) => [...before, { name: file.name, error }])
    }
    setSending(undefined)
  }

  return (
    <div className="space-y-2">
      <input
        ref={field}
        type="file"
        multiple
        accept={fileTypes.join(',')}
        onChange={sendAll}
        aria-label={t('add')}
        className="hidden"
      />
      <PendingButton type="button" outline pending={sending !== undefined} onClick={() => field.current?.click()}>
        {t('add')}
      </PendingButton>
      <p role="status" className="text-base/6 text-zinc-500 sm:text-sm/6 dark:text-zinc-400">
        {sending !== undefined && t('sending', { name: sending })}
      </p>
      {refusals.map(({ name, error }, index) => (
        <FormError key={index} text={`${name}: ${errorText(error)}`} />
      ))}
    </div>
  )
}

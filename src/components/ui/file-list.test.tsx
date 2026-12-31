import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { FileList } from './file-list'

const action = async () => ({ ok: true }) as const
const file = {
  id: '0b8f7c1e-1111-4111-8111-111111111111',
  name: 'nota.pdf',
  type: 'application/pdf',
  size: 1,
  addedBy: 'Budi Contoh',
  // Already the next day in Jakarta.
  addedAt: new Date('2026-12-23T20:00:00Z'),
}

const render = async (props: Partial<ComponentProps<typeof FileList>>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <FileList files={[file]} kind="test.record" record="the-record" timeZone="Asia/Jakarta" {...props} />
    </NextIntlClientProvider>
  )

test('shows a file with its links, its size, who added it and the day in the zone of the page', async () => {
  const html = await render({})
  expect(html).toMatch(new RegExp(`<a href="/direct/files/${file.id}" target="_blank"[^>]*>nota.pdf</a>`))
  expect(html).toMatch(new RegExp(`<a href="/direct/files/${file.id}\\?download"[^>]*>Download</a>`))
  expect(html).toContain('1 kB · Budi Contoh, Dec 24, 2026')
  // The focus can be put on the heading after a removal.
  expect(html).toMatch(/<h2[^>]* tabindex="-1"[^>]*>Files<\/h2>/)
})

test.each([
  [1024, '1 kB'],
  [1025, '2 kB'],
  [1023 * 1024, '1,023 kB'],
  [1023 * 1024 + 1, '1.0 MB'],
  [1024 * 1024, '1.0 MB'],
  [1.25 * 1024 * 1024, '1.3 MB'],
  [20 * 1024 * 1024, '20.0 MB'],
])('shows %d bytes as %s', async (size, text) => {
  expect(await render({ files: [{ ...file, size }] })).toContain(`${text} · `)
})

test('only shows without the two actions', async () => {
  const html = await render({})
  expect(html).not.toContain('<input')
  expect(html).not.toContain('<button')
})

test('offers a field for the four types, several at once, and a button to remove each file', async () => {
  const html = await render({ upload: action, remove: action })
  const field = html.match(/<input[^>]*>/)![0]
  expect(field).toContain('type="file"')
  expect(field).toContain('multiple=""')
  expect(field).toContain('accept="application/pdf,image/jpeg,image/png,image/webp"')
  expect(field).toContain('aria-label="Add a photo or a file"')
  expect(html).toMatch(/<button[^>]* aria-label="Remove: nota.pdf"/)
  // It asks before it removes.
  expect(html).not.toContain('This cannot be undone')
})

test('links a file to a question about it only when it is told that one can be asked', async () => {
  const html = await render({ ask: true })
  expect(html).toMatch(
    new RegExp(`<a [^>]*aria-label="Ask the assistant: nota.pdf"[^>]*href="/assistant\\?file=${file.id}"[^>]*>Ask the`)
  )
  expect(await render({ upload: action, remove: action })).not.toContain('/assistant')
})

test('says so when there is no file', async () => {
  const html = await render({ files: [] })
  expect(html).toContain('No files yet.')
  expect(html).not.toContain('<li')
})

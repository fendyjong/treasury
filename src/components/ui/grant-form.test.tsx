import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { GrantForm } from './grant-form'
import { TakeBackButton } from './take-back-button'

const render = async (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {node}
    </NextIntlClientProvider>
  )
const action = async () => ({ ok: true }) as const

test('the grant form suggests the users, names every box and ticks none', async () => {
  const html = await render(
    <GrantForm
      users={[{ username: 'siti', displayName: 'Siti Contoh' }]}
      groups={[
        { heading: 'Accounts', boxes: [{ name: 'books.account.view', label: 'View the account' }] },
        { heading: 'Entries', boxes: [{ name: 'books.entry.edit', label: 'Change the entry' }] },
      ]}
      action={action}
      hidden={{ taxpayer: 'the-taxpayer' }}
    />
  )
  expect(html).toContain('<option value="siti">Siti Contoh</option>')
  const list = html.match(/<datalist id="([^"]+)"/)![1]
  expect(html).toMatch(new RegExp(`<input[^>]* list="${list}"[^>]* name="toUsername"`))
  expect(html).toContain('<input type="hidden" name="taxpayer" value="the-taxpayer"/>')
  expect(html).toMatch(/<input[^>]* type="date"[^>]* name="endsOn"/)
  for (const text of ['Accounts', 'View the account', 'Entries', 'Change the entry']) expect(html).toContain(text)
  for (const text of ['View only', 'Bookkeeping', 'Everything', 'Ends on (optional)', 'Save'])
    expect(html).toContain(text)

  expect(html.match(/role="checkbox"/g)).toHaveLength(2)
  expect(html).not.toContain('aria-checked="true"')
  expect(html).not.toContain('name="action"')
})

test('the button to take a grant back sends its id and the fields of the page', async () => {
  const html = await render(<TakeBackButton grantId="the-grant" action={action} hidden={{ account: 'the-account' }} />)
  expect(html).not.toContain('aria-label')
  expect(html).toContain('<input type="hidden" name="grantId" value="the-grant"/>')
  expect(html).toContain('<input type="hidden" name="account" value="the-account"/>')
  expect(html).toContain('Take back')
})

test('the button to take a grant back can be told from the others by its name', async () => {
  const html = await render(<TakeBackButton grantId="the-grant" action={action} hidden={{}} label="Take back: Siti" />)
  expect(html).toMatch(/<button[^>]* aria-label="Take back: Siti"/)
})

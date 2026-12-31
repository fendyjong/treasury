import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { EntryForm } from './entry-form'

const account = (id: string, code: string, name: string) => ({ id, code, name, archived: false })
const choice = {
  accounts: ['land'],
  assets: [{ id: 'plot', label: 'Tanah Contoh (2020)', readable: true }],
  mayCreate: true,
  country: 'ID',
}

type Start = ComponentProps<typeof EntryForm>['start']
/** The form for a new entry, as text. */
async function renderNew(start?: Start) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <EntryForm
        action={async () => ({ ok: true })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[account('land', '1500', 'Fixed assets'), account('cash', '1000', 'Cash')]}
        choice={choice}
        date="2026-03-01"
        start={start}
      />
    </NextIntlClientProvider>
  )
}

/** The form for an entry that has 5.00 on a fixed asset and `credit` on cash, as text. */
async function render(credit: string, withChoice = true) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <EntryForm
        action={async () => ({ ok: true })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[account('land', '1500', 'Fixed assets'), account('cash', '1000', 'Cash')]}
        choice={withChoice ? choice : undefined}
        date="2026-03-01"
        entry={{
          id: 'the-entry',
          version: 1,
          cancelled: false,
          description: 'Contoh',
          lines: [
            { account: 'land', debit: '5.00', credit: '', memo: '', position: 1, asset: 'plot' },
            { account: 'cash', debit: '', credit, memo: '', position: 2 },
          ],
        }}
      />
    </NextIntlClientProvider>
  )
  return html.replaceAll('\u00a0', ' ')
}
const rowsOf = (html: string) => html.match(/<tbody.*<\/tbody>/)![0].match(/<tr.*?<\/tr>/g)!

test('the difference is shown only while the totals differ', async () => {
  const equal = await render('5.00')
  expect(rowsOf(equal).at(-1)).toMatch(/>Total<.*IDR 5\.00.*IDR 5\.00/)
  expect(equal).not.toContain('Difference')

  const unequal = await render('3.00')
  expect(rowsOf(unequal).at(-1)).toMatch(/>Total<.*IDR 5\.00.*IDR 3\.00/)
  expect(unequal).toMatch(/Difference <strong[^>]*>IDR 2\.00</)
})

test('a line whose account takes an asset has a second row for it, over all columns', async () => {
  const [land, asset, cash, total, ...more] = rowsOf(await render('5.00'))
  expect(more).toEqual([])
  expect(land).toMatch(/name="position" value="1".*name="asset" value="plot".*name="account"/)
  expect(asset).toMatch(/^<tr[^>]*><td colSpan="5"[^>]*>.*aria-label="Asset"/)
  expect(asset.match(/<td/g)).toHaveLength(1)
  expect(cash).toMatch(/name="position" value="2".*name="asset" value="".*name="account"/)
  expect(total).toContain('>Total<')
})

test('without a choice of assets no line has a second row or sends an asset', async () => {
  const html = await render('5.00', false)
  expect(rowsOf(html)).toHaveLength(3)
  expect(html).not.toContain('name="asset"')
})

test('the hidden name of the last column stays inside the table, so that a phone scrolls the table and not the page', async () => {
  expect(await render('5.00')).toMatch(/<th class="relative [^>]*><span class="sr-only">Remove line<\/span>/)
})

test('a new entry starts with what was proposed, as new lines without an asset, and never as an entry to change', async () => {
  const lines = [
    { account: 'land', debit: '5.00', credit: '', memo: 'Pagar' },
    { account: '', debit: '', credit: '3.00', memo: '' },
    { account: 'cash', debit: '', credit: '2.00', memo: '' },
  ]
  const html = await renderNew({ description: 'Pagar baru', lines })
  expect(html).toMatch(/name="description"[^>]* value="Pagar baru"/)
  expect(html).not.toMatch(/name="(entry|version)"/)
  const [land, asset, open, cash] = rowsOf(html)
  expect(land).toMatch(/name="position" value="".*name="asset" value="".*value="land" selected="".*value="5\.00"/)
  expect(land).toContain('value="Pagar"')
  expect(asset).toContain('aria-label="Asset"')
  expect(open).toMatch(/<option value="" selected="">.*value="3\.00"/)
  expect(cash).toMatch(/value="cash" selected="".*value="2\.00"/)
})

test('a proposal of one line gets a second one, and without a proposal there are two empty ones', async () => {
  const one = await renderNew({ description: '', lines: [{ account: 'cash', debit: '5.00', credit: '', memo: '' }] })
  expect(one.match(/name="account"/g)).toHaveLength(2)
  const none = await renderNew()
  expect(none.match(/name="account"/g)).toHaveLength(2)
  expect(rowsOf(none).join()).not.toMatch(/value="\d/)
})

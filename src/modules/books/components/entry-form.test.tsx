import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { ForeignFields } from '../fill-in'
import { EntryForm } from './entry-form'

const account = (id: string, code: string, name: string, currency: string | null = null) => ({
  id,
  code,
  name,
  archived: false,
  type: 'asset' as const,
  isCash: id !== 'land',
  currency,
})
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
        workOut={async () => ({ ok: true, values: [] })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[
          account('land', '1500', 'Fixed assets'),
          account('cash', '1000', 'Cash'),
          account('usd', '1010', 'Dollars', 'USD'),
        ]}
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
        workOut={async () => ({ ok: true, values: [] })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[
          account('land', '1500', 'Fixed assets'),
          account('cash', '1000', 'Cash'),
          account('usd', '1010', 'Dollars', 'USD'),
        ]}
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

/** The form for an entry with one line of foreign money, as its rows. */
async function renderForeign(foreign: ForeignFields, debit: string, credit: string) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <EntryForm
        action={async () => ({ ok: true })}
        workOut={async () => ({ ok: true, values: [] })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[account('usd', '1010', 'Dollars', 'USD'), account('cash', '1000', 'Cash')]}
        date="2026-03-01"
        entry={{
          id: 'the-entry',
          version: 1,
          cancelled: false,
          description: 'Contoh',
          lines: [
            { account: 'usd', debit, credit, memo: '', position: 0, foreign },
            { account: 'cash', debit: credit, credit: debit, memo: '', position: 1 },
          ],
        }}
      />
    </NextIntlClientProvider>
  )
  return html.replaceAll('\u00a0', ' ')
}
const sentForeign = (html: string) =>
  [...html.matchAll(/name="foreign" value="([^"]*)"/g)].map(([, value]) => value.replaceAll('&quot;', '"'))
const button = /<div([^>]*)><button[^>]*type="button"[^>]*>(?:<span[^>]*><\/span>)?Work out foreign money/

test('a purchase has a second row with its amount, its rate and its day, and its value is not typed', async () => {
  const foreign = { what: 'bought' as const, amount: '100.00', rate: '14000', day: '' }
  const html = await renderForeign(foreign, '1400000.00', '')
  const [line, more, cash, total, ...others] = rowsOf(html)
  expect(others).toEqual([])
  expect(line.match(/readOnly=""/g)).toHaveLength(2)
  expect(more).toMatch(/^<tr[^>]*><td colSpan="5"/)
  for (const text of ['Money in USD', 'Bought or received', 'Moved in from another account', 'Goes out'])
    expect(more).toContain(text)
  for (const label of ['Amount in USD', 'Rate, IDR for 1 USD', 'Day bought, empty for the date of the entry'])
    expect(more).toContain(label)
  expect(more).toContain('value="14000"')
  expect(cash).not.toContain('readOnly')
  expect(total).toContain('>Total<')
  expect(sentForeign(html)).toEqual([JSON.stringify(foreign), ''])
  // On the page and hidden: a button that left it would take the focus along.
  expect(html.match(button)![1]).toContain('hidden=""')
})

test.each(['moved', 'out'] as const)(
  'money that is %s asks for its amount alone and shows the button',
  async (what) => {
    const foreign = { what, amount: '50.00', rate: '', day: '' }
    const html = await (what === 'out'
      ? renderForeign(foreign, '', '700000.00')
      : renderForeign(foreign, '700000.00', ''))
    const [line, more] = rowsOf(html)
    expect(line.match(/readOnly=""/g)).toHaveLength(2)
    expect(more).toContain('Amount in USD')
    for (const label of ['Rate, IDR', 'Day bought']) expect(more).not.toContain(label)
    expect(html.match(button)![1]).not.toContain('hidden')
  }
)

test('a rate that could have a mark for thousands is answered at once with how to write it', async () => {
  const foreign = { what: 'bought' as const, amount: '100.00', day: '' }
  const says = async (rate: string) => rowsOf(await renderForeign({ ...foreign, rate }, '', ''))[1]
  expect(await says('14.000')).toContain(
    'Write 14000, without a mark for thousands. If you mean decimals, write 14.0000.'
  )
  expect(await says('1,085')).toContain('write 1,0850.')
  for (const clear of ['14000', '14.0000', '']) expect(await says(clear)).not.toContain('mark for thousands')
})

test('the value of a line of foreign money stands in the row under it as soon as there is one', async () => {
  const rowUnder = async (...line: Parameters<typeof renderForeign>) =>
    rowsOf(await renderForeign(...line))[1]
      .split(/<[^>]*>/)
      .join('')
  const bought = { what: 'bought' as const, amount: '100.00', rate: '14000', day: '' }
  expect(await rowUnder(bought, '1400000.00', '')).toContain('Value IDR 1,400,000.00')
  const out = { what: 'out' as const, amount: '50.00', rate: '', day: '' }
  expect(await rowUnder(out, '', '700000.00')).toContain('Value IDR 700,000.00')
  expect(await rowUnder(out, '', '')).not.toContain('Value')
})

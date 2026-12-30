import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { StatBoxes, type Stat } from './stat-boxes'

const messages = await loadMessages('en')
const draw = (stats: Stat[]) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <StatBoxes stats={stats} />
    </NextIntlClientProvider>
  )
const stat = (label: string, more: Partial<Stat> = {}): Stat => ({ label, value: '5.00', ...more })

test.each([2, 3, 4])('draws %i boxes, each with its label and its figure', (count) => {
  const html = draw(Array.from({ length: count }, (_, index) => stat(`Box ${index}`)))
  expect(html.match(/<dt/g)).toHaveLength(count)
  expect(html.match(/<dd/g)).toHaveLength(count)
  expect(html).toContain('Box 1')
})

test('last year stands on a second line, with the change after a dot when there is one', () => {
  expect(draw([stat('A')])).not.toContain('Last year')
  const first = draw([stat('A', { before: '0.00' })])
  expect(first).toContain('Last year 0.00')
  expect(first).not.toContain('·')
  // The dot goes to the next line together with the change.
  expect(draw([stat('A', { before: '4.00', change: '+25.0%' })])).toContain(
    'Last year 4.00 <span class="whitespace-nowrap">· <span>+25.0%</span></span>'
  )
})

test('better and worse have a colour and a hidden word, and any other change has neither', () => {
  const change = { before: '4.00', change: '+25.0%' }
  const better = draw([stat('A', { ...change, tone: 'better' })])
  expect(better).toMatch(/class="text-emerald-700 dark:text-emerald-500">\+25\.0%<span class="sr-only"> better</)
  const worse = draw([stat('A', { ...change, tone: 'worse' })])
  expect(worse).toMatch(/class="text-rose-700 dark:text-rose-500">\+25\.0%<span class="sr-only"> worse</)
  expect(draw([stat('A', change)])).not.toMatch(/emerald|rose|sr-only/)
})

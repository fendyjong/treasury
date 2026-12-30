import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { BarChart, type Bar } from './bar-chart'

const none: Bar = { label: '', now: '0.00', before: '0.00' }
const bars = (own: Partial<Bar>[]) =>
  Array.from({ length: 12 }, (_, index): Bar => ({ ...none, ...own[index], label: `M${index + 1}` }))
const draw = (own: Partial<Bar>[], max: string) =>
  renderToStaticMarkup(
    <BarChart
      title="T"
      bars={bars(own)}
      now="2026"
      before="2025"
      max={max}
      month="Col"
      show={(amount) => `<${amount}>`}
    />
  )
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
/** The heights of the bars, last year's before this year's for each month. */
const heights = (html: string) => [...html.matchAll(/style="height:([^"]+)"/g)].map(([, height]) => height)

test('a bar is as high as its share of the largest amount of both charts', () => {
  const html = draw(
    [
      { now: '50.00', before: '25.00' },
      { now: '200.00', before: '10.00' },
    ],
    '200.00'
  )
  expect(heights(html).slice(0, 4)).toEqual(['12.5%', '25%', '5%', '100%'])
  expect(heights(html)).toHaveLength(24)
})

test('zero, an amount below it, a month ahead and a scale of zero have no bar', () => {
  const html = draw(
    [
      { now: '0.00', before: '-5.00' },
      { now: null, before: '10.00' },
    ],
    '10.00'
  )
  expect(heights(html).slice(0, 4)).toEqual(['0', '0', '100%', '0'])
  expect(html.match(/invisible/g)).toHaveLength(23)
  expect(draw([], '0.00').match(/invisible/g)).toHaveLength(24)
})

test('the table for screen readers has every figure, and the bars are hidden from them', () => {
  const html = draw(
    [
      { now: '-5.00', before: '25.00' },
      { now: null, before: '10.00' },
    ],
    '25.00'
  )
  const [picture, table] = html.split('<div class="sr-only">')
  expect(picture).toMatch(/<h2[^>]*>T<\/h2><div aria-hidden="true"/)
  expect(table).toContain('<th scope="col">Col</th><th scope="col">2026</th><th scope="col">2025</th>')
  expect(table).toContain('<th scope="row">M1</th><td><-5.00></td><td><25.00></td>')
  expect(table).toContain('<th scope="row">M2</th><td></td><td><10.00></td>')
  expect(table.match(/<th scope="row">/g)).toHaveLength(12)
})

test('no text comes from the chart itself', () => {
  const texts = [...draw([], '0.00').matchAll(/>([^<>]+)</g)].map(([, text]) => text)
  expect(texts.filter((text) => !/^(T|Col|2025|2026|M\d+|0\.00)$/.test(text))).toEqual([])
})

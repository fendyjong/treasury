import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { RingChart, RingKey } from './ring-chart'

test('each part takes its share of the ring, one after the other, in a shade of its own', () => {
  const html = renderToStaticMarkup(<RingChart parts={[0.5, 0.2, 0.2, 0.1]} total="T" />)
  expect(html).toContain(
    'conic-gradient(var(--ring-1) 0% 50%, var(--ring-2) 50% 70%, var(--ring-3) 70% 90%, var(--ring-4) 90% 100%)'
  )
  expect(renderToStaticMarkup(<RingChart parts={[1]} total="T" />)).toContain('conic-gradient(var(--ring-1) 0% 100%)')
})

test('the ring and its keys are hidden from screen readers, and the total is the only text', () => {
  const html = renderToStaticMarkup(
    <>
      <RingChart parts={[1]} total="T" />
      <RingKey index={2} />
    </>
  )
  expect(html.match(/aria-hidden="true"/g)).toHaveLength(2)
  expect(html).toContain('background:var(--ring-3)')
  expect([...html.matchAll(/>([^<]+)</g)].map(([, text]) => text)).toEqual(['T'])
  expect(html).toMatch(/<\/div><p [^>]*>T<\/p>/)
})

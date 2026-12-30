import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { PendingButton } from './pending-button'

// The kit's classes name `disabled` too, so the attributes are looked for without them.
const attributes = (html: string) => html.match(/<button[^>]*>/)![0].replace(/ class="[^"]*"/, '')

test('a button that waits says so and is not disabled', () => {
  const html = renderToStaticMarkup(<PendingButton pending>Save</PendingButton>)
  expect(attributes(html)).toContain(' aria-disabled="true"')
  expect(attributes(html)).not.toContain(' disabled')
})

test('a button that does not wait has neither', () => {
  const html = renderToStaticMarkup(<PendingButton pending={false}>Save</PendingButton>)
  expect(attributes(html)).not.toContain('disabled')
})

test('it sends its form unless told otherwise, and keeps the classes it is given', () => {
  const own = renderToStaticMarkup(<PendingButton pending={false}>Save</PendingButton>)
  expect(attributes(own)).toContain(' type="submit"')
  const other = renderToStaticMarkup(
    <PendingButton type="button" className="w-full" pending={false}>
      Add
    </PendingButton>
  )
  expect(attributes(other)).toContain(' type="button"')
  expect(other).toMatch(/class="[^"]*\bw-full\b[^"]*\baria-disabled:opacity-50\b/)
})

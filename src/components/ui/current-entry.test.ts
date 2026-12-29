import { expect, test } from 'vitest'
import { isCurrentEntry } from './current-entry'

test.each([
  ['/books', '/books', true],
  ['/books', '/books/2026/12', true],
  ['/books', '/bookshelf', false],
  ['/books', '/', false],
  ['/', '/', true],
  ['/', '/books', false],
])('the entry %s on the page %s: %s', (href, pathname, current) => {
  expect(isCurrentEntry(href, pathname)).toBe(current)
})

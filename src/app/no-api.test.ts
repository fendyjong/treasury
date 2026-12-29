import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { expect, test } from 'vitest'

/** Treasury has no API: a route may only send a stored file or the assistant's answer, from src/app/direct/. */
const forbidden = (files: string[]) =>
  files.filter((file) => /(^|\/)route\.(ts|tsx|js|jsx)$/.test(file) && !file.startsWith('direct/'))

test('tells a route outside direct/ from one inside it and from other files', () => {
  const allowed = ['direct/files/[id]/route.ts', '(app)/route/page.tsx', '(app)/my-route.ts']
  const offending = ['route.ts', 'api/books/route.js', '(app)/books/route.tsx', '(app)/direct/route.jsx']
  expect(forbidden([...allowed, ...offending])).toEqual(offending)
})

test('no route exists outside src/app/direct/', async () => {
  expect(forbidden(await readdir('src/app', { recursive: true }))).toEqual([])
})

test.each(['pages', 'src/pages'])('there is no %s folder, the older way to make an endpoint', (folder) => {
  expect(existsSync(folder)).toBe(false)
})

import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'

test('every page under the sidebar, and what answers where there is none, asks for a signed-in user first', async () => {
  const folder = 'src/app/(app)'
  // It renders nothing, so it needs no user.
  const leftOut = path.join('@notices', 'default.tsx')
  const pages = (await readdir(folder, { recursive: true })).filter(
    (file) => ['page.tsx', 'default.tsx'].includes(path.basename(file)) && file !== leftOut
  )
  expect(pages).toEqual(expect.arrayContaining(['page.tsx', 'default.tsx']))

  const open = []
  for (const page of pages) {
    const code = await readFile(path.join(folder, page), 'utf8')
    // The first statement of the page itself, so nothing is read before it.
    if (!/export default async function \w+\([^)]*\) \{\n\s+(const \w+ = )?await requireUser\(\)\n/.test(code))
      open.push(page)
  }
  expect(open).toEqual([])
})

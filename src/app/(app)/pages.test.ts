import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'

test('every page under the sidebar asks for a signed-in user first', async () => {
  const folder = 'src/app/(app)'
  const pages = (await readdir(folder, { recursive: true })).filter((file) => path.basename(file) === 'page.tsx')
  expect(pages).toContain('page.tsx')

  const open = []
  for (const page of pages) {
    const code = await readFile(path.join(folder, page), 'utf8')
    // The first statement of the page itself, so nothing is read before it.
    if (!/export default async function \w+\([^)]*\) \{\n\s+(const \w+ = )?await requireUser\(\)\n/.test(code))
      open.push(page)
  }
  expect(open).toEqual([])
})

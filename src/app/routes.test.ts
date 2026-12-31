// Two internals of Next.js: an update of it may need the call below adjusted. When the check is gone, one browser test
// against `next dev` that opens /sign-in replaces this file.
import { normalizeCatchAllRoutes } from 'next/dist/server/lib/router-utils/normalize-catchall-routes'
import { normalizeAppPath } from 'next/dist/shared/lib/router/utils/app-paths'
import { readdir } from 'node:fs/promises'
import { expect, test } from 'vitest'

// Only `next dev` applies the check, and it drops a page that fails it: the page is then not found there.
test('every page builds a complete route under `next dev`', async () => {
  const files = await readdir('src/app', { recursive: true })
  const named = (name: string) =>
    files.filter((file) => `/${file}`.endsWith(`/${name}.tsx`)).map((file) => `/${file.slice(0, -'.tsx'.length)}`)

  const appPaths: Record<string, string[]> = {}
  for (const page of named('page')) (appPaths[normalizeAppPath(page)] ??= []).push(page)
  expect(Object.keys(appPaths)).toContain('/sign-in')

  const defaultAppPaths = named('default')
  expect(normalizeCatchAllRoutes(appPaths, undefined, { strictRouteMatching: true, defaultAppPaths })).toEqual({
    unmatchedAppPages: [],
    incompatibleParallelRouteSlots: [],
  })
})

import { expect, test } from 'vitest'
import nextConfig from './next.config'

test('a form with a file of 20 MB passes both limits of Next.js', () => {
  expect(nextConfig.experimental).toMatchObject({
    serverActions: { bodySizeLimit: '21mb' },
    proxyClientMaxBodySize: '21mb',
  })
})

test('`next dev` writes no AGENTS.md into the checkout', () => {
  expect(nextConfig).toMatchObject({ agentRules: false, experimental: { agentUpgrade: false } })
})

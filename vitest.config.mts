import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` throws outside a server component; the package ships this empty module for the server.
      'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)),
    },
  },
  test: {
    include: ['**/*.test.{ts,tsx}'],
    exclude: [...configDefaults.exclude, '.worktrees/**', '.pitcall/**', 'tests/e2e/**'],
    globalSetup: './tests/global-setup.ts',
    // Nothing answers there: a test that forgets to stand in for OpenRouter must not reach the real one.
    env: { OPENROUTER_URL: 'http://127.0.0.1:9' },
    // The files share one database, so two must never write to it at once.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})

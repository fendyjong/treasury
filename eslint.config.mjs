import nextVitals from 'eslint-config-next/core-web-vitals'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  ...nextVitals,
  globalIgnores([
    '.next/**',
    'next-env.d.ts',
    '.worktrees/**',
    '.pitcall/**',
    'playwright-report/**',
    'test-results/**',
    'coverage/**',
    // Written by `npm run db:types`.
    'src/db/types.ts',
  ]),
  {
    rules: {
      '@next/next/no-img-element': 'off',
    },
  },
])

import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  // A worktree lies inside the main checkout; without this Next.js may pick the outer lockfile's folder.
  turbopack: { root: __dirname },
}

export default createNextIntlPlugin()(nextConfig)

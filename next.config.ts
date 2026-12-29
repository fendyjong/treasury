import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  // A worktree lies inside the main checkout; without this Next.js may pick the outer lockfile's folder.
  turbopack: { root: __dirname },
  // A file of 20 MB and the form around it. Both are needed: the second cuts a larger form off without an error.
  experimental: { serverActions: { bodySizeLimit: '21mb' }, proxyClientMaxBodySize: '21mb' },
}

export default createNextIntlPlugin()(nextConfig)

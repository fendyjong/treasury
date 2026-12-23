import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { brokenRule } from './check-real-data.mjs'

test.each([
  'NewMF1/readme.md',
  'tests/fixtures/newmf-copy/a.txt',
  'docs/NEWMF.md',
  'ledger.dbf',
  'src/LEDGER.DBF',
  'exports/2026.csv',
  'public/scan.jpg',
  'public/deed.PDF',
  'backup.tar.gz',
  'data/.db',
  'dump.sql',
  'db/dump.SQL',
  'db/migrations.sql',
  'src/components/logo.png',
  'photo.webp',
])('%s offends', (file) => {
  expect(brokenRule(file)).toEqual(expect.any(String))
})

test.each([
  'src/app/page.tsx',
  'docs/about-newmf.md',
  'db/migrations/20260101000000_platform_first.sql',
  'tests/fixtures/invented.csv',
  'tests/fixtures/invented.dbf',
  'tests/fixtures/invented.sql',
  'tests/fixtures/invented.png',
  'public/logo.png',
  'src/app/icon.png',
  'src/app/favicon.ico',
  'src/csv',
  'Dockerfile',
])('%s is allowed', (file) => {
  expect(brokenRule(file)).toBeUndefined()
})

describe('on a repository', () => {
  let repository: string

  function git(...args: string[]) {
    const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false']
    const { status, stdout, stderr } = spawnSync('git', [...identity, ...args], { cwd: repository, encoding: 'utf8' })
    if (status !== 0) throw new Error(stderr)
    return stdout.trim()
  }

  async function add(file: string) {
    await mkdir(path.dirname(path.join(repository, file)), { recursive: true })
    await writeFile(path.join(repository, file), 'invented')
    git('add', '--force', file)
  }

  function guard(...args: string[]) {
    const script = path.resolve('scripts/check-real-data.mjs')
    return spawnSync('node', [script, ...args], { cwd: repository, encoding: 'utf8' })
  }

  beforeEach(async () => {
    repository = await mkdtemp(path.join(tmpdir(), 'treasury-guard-'))
    git('init', '--quiet', '--initial-branch=main')
    await add('readme.md')
    git('commit', '--quiet', '--message=first')
    git('tag', 'start')
  })

  afterEach(() => rm(repository, { recursive: true }))

  test('passes when nothing offends', () => {
    expect(guard()).toMatchObject({ status: 0, stderr: '' })
    expect(guard('--commits', 'start..HEAD')).toMatchObject({ status: 0, stderr: '' })
  })

  test('names every tracked path that offends, one with a letter outside ASCII included', async () => {
    await add('dump.sql')
    await add('scans/akta-é.pdf')
    const { status, stderr } = guard()
    expect(status).toBe(1)
    expect(stderr).toContain('dump.sql: ')
    expect(stderr).toContain('scans/akta-é.pdf: ')
  })

  test('a path added in one commit and removed in the next offends', async () => {
    await add('a.txt')
    await add('scan-é.pdf')
    git('commit', '--quiet', '--message=add')
    git('rm', '--quiet', 'scan-é.pdf')
    git('commit', '--quiet', '--message=remove')

    expect(guard().status).toBe(0)
    const { status, stderr } = guard('--commits', 'start..HEAD')
    expect(status).toBe(1)
    expect(stderr).toMatch(/^scan-é\.pdf: /)
  })

  test('a renamed path offends under its new name', async () => {
    git('mv', 'readme.md', 'readme.bak')
    git('commit', '--quiet', '--message=rename')
    expect(guard('--commits', 'start..HEAD').stderr).toMatch(/^readme\.bak: /)
  })

  test('a path that only a merge commit added offends', async () => {
    git('switch', '--quiet', '--create', 'side')
    await add('side.txt')
    git('commit', '--quiet', '--message=side')
    git('switch', '--quiet', 'main')
    await add('main.txt')
    git('commit', '--quiet', '--message=main')
    git('merge', '--quiet', '--no-commit', 'side')
    await add('export.csv')
    git('commit', '--quiet', '--message=merge')

    const { status, stderr } = guard('--commits', 'start..HEAD')
    expect(status).toBe(1)
    expect(stderr).toMatch(/^export\.csv: /)
  })

  test('a commit that only removes an offending path passes', async () => {
    await add('export.csv')
    git('commit', '--quiet', '--message=add')
    git('tag', 'added')
    git('rm', '--quiet', 'export.csv')
    git('commit', '--quiet', '--message=remove')
    expect(guard('--commits', 'added..HEAD')).toMatchObject({ status: 0, stderr: '' })
  })

  test.each([[['--commits']], [['--commits', 'no-such-ref..HEAD']], [['--other']]])('%j fails', (args) => {
    expect(guard(...args).status).not.toBe(0)
  })
})

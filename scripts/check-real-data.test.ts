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
  'scan.pdf ',
  'old.csv.',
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
  'src/app/help/page.mdx',
  'Dockerfile',
])('%s is allowed', (file) => {
  expect(brokenRule(file)).toBeUndefined()
})

test.each(
  [
    '.dbf .dat .ntx .mem .dez .mdb .accdb .dbt .ndx .cdx',
    '.csv .tsv .xls .xlsx .ods .doc .docx .odt .xlsm .xlsb',
    '.pdf .jpg .jpeg .heic .tif .tiff .bmp .gif',
    '.zip .7z .rar .tar .gz .tgz .bak .dump .sqlite .db .sqlite3 .db3 .xz .bz2 .zst',
    '.sql .png .webp .ico',
  ].flatMap((extensions) => extensions.split(' '))
)('%s offends at the root and is allowed in tests/fixtures/', (extension) => {
  expect(brokenRule(`invented${extension}`)).toEqual(expect.any(String))
  expect(brokenRule(`tests/fixtures/invented${extension}`)).toBeUndefined()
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

  function guardIn(folder: string, ...args: string[]) {
    const script = path.resolve('scripts/check-real-data.mjs')
    return spawnSync('node', [script, ...args], { cwd: path.join(repository, folder), encoding: 'utf8' })
  }
  const guard = (...args: string[]) => guardIn('.', ...args)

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

  test('judges the whole repository from a subfolder, by the full paths', async () => {
    await add('tests/fixtures/invented.csv')
    await add('export.csv')
    git('commit', '--quiet', '--message=add')
    git('config', 'diff.relative', 'true')

    for (const args of [[], ['--commits', 'start..HEAD']]) {
      const { status, stderr } = guardIn('tests', ...args)
      expect(status).toBe(1)
      expect(stderr).toMatch(/^export\.csv: .*\n$/)
    }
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

  test.each([
    [['--commits']],
    [['--commits', 'no-such-ref..HEAD']],
    [['--commits', '..HEAD']],
    [['--commits', 'start..']],
    [['--commits', 'HEAD']],
    [['--commits', 'readme.md']],
    [['--commits', '-n0']],
    [['--commits', '--max-count=0..1']],
    [['--other']],
  ])('%j fails', (args) => {
    expect(guard(...args).status).not.toBe(0)
  })
})

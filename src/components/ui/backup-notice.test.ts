import { locales, type Locale } from '@/i18n/locales'
import { createFormatter, createTranslator } from 'next-intl'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { BackupNotice } from './backup-notice'

const screen = vi.hoisted(() => ({ locale: 'en' as Locale }))
vi.mock('next-intl/server', async () => {
  const { loadMessages } = await import('@/i18n/messages')
  return {
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: screen.locale, messages: await loadMessages(screen.locale), namespace }),
    getFormatter: async () => createFormatter({ locale: screen.locale }),
  }
})

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const FILES = ['home.ok', 'cloud.ok', 'home.verified', 'cloud.verified']
let folder: string

/** Writes a time file as the backup service does, `age` milliseconds old. */
async function write(name: string, age: number) {
  await writeFile(path.join(folder, name), `${new Date(Date.now() - age).toISOString().slice(0, 19)}Z\n`)
}

async function shown() {
  const notice = await BackupNotice()
  return notice && renderToStaticMarkup(notice)
}

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-backup-state-'))
  vi.stubEnv('BACKUP_STATE_DIR', folder)
  vi.stubEnv('TZ', 'Asia/Jakarta')
  screen.locale = 'en'
  await write('installed', 100 * DAY)
  for (const name of FILES) await write(name, HOUR)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true })
})

test('shows nothing without the setting, whatever the files say', async () => {
  await rm(path.join(folder, 'home.ok'))
  vi.stubEnv('BACKUP_STATE_DIR', '')
  expect(await shown()).toBeNull()
})

test('shows nothing while both places have a new backup and a new trial', async () => {
  expect(await shown()).toBeNull()
  for (const name of ['home.ok', 'cloud.ok']) await write(name, 3 * DAY - HOUR)
  for (const name of ['home.verified', 'cloud.verified']) await write(name, 40 * DAY - HOUR)
  expect(await shown()).toBeNull()
})

test.each([
  ['home.ok', 3],
  ['cloud.ok', 3],
  ['home.verified', 40],
  ['cloud.verified', 40],
])('shows the text when %s is older than %i days', async (name, days) => {
  await write(name, days * DAY + HOUR)
  expect(await shown()).toContain('Backups are not working.')
})

test.each(FILES)('shows the text when %s is missing, holds no time, or lies a day ahead', async (name) => {
  await rm(path.join(folder, name))
  expect(await shown()).toContain('Backups are not working.')
  await writeFile(path.join(folder, name), 'yesterday\n')
  expect(await shown()).toContain('Backups are not working.')
  await write(name, -DAY)
  expect(await shown()).toContain('Backups are not working.')
})

test('takes a clock that is a little ahead for right', async () => {
  await write('home.ok', -HOUR / 2)
  expect(await shown()).toBeNull()
})

test.each(FILES)('waits two days after the installation for a missing %s', async (name) => {
  await rm(path.join(folder, name))
  await write('installed', 2 * DAY - HOUR)
  expect(await shown()).toBeNull()
  await write('installed', 2 * DAY + HOUR)
  expect(await shown()).toContain('Backups are not working.')
})

test('does not wait for an old file, nor when the time of the installation is missing too', async () => {
  await write('installed', HOUR)
  await write('home.ok', 4 * DAY)
  expect(await shown()).toContain('Backups are not working.')
  await rm(path.join(folder, 'home.ok'))
  await rm(path.join(folder, 'installed'))
  expect(await shown()).toContain('Backups are not working.')
})

test('names the older of the last good backups in the time zone of the settings, or a dash', async () => {
  // Six in the evening in London is the next day in Jakarta.
  await writeFile(path.join(folder, 'home.ok'), '2026-03-09T18:00:00Z\n')
  await writeFile(path.join(folder, 'cloud.ok'), '2026-03-11T18:00:00Z\n')
  expect(await shown()).toContain('Last good backup: March 10, 2026. Tell')
  await writeFile(path.join(folder, 'home.ok'), '2026-03-12T18:00:00Z\n')
  expect(await shown()).toContain('Last good backup: March 12, 2026. Tell')
  await rm(path.join(folder, 'cloud.ok'))
  expect(await shown()).toContain('Last good backup: –. Tell')
})

test.each<[Locale, string]>([
  ['id', 'Pencadangan bermasalah. Cadangan baik terakhir: 10 Maret 2026. Beri tahu orang yang mengurus server.'],
  ['en', 'Backups are not working. Last good backup: March 10, 2026. Tell the person who runs the server.'],
  ['zh', '备份出现问题。上次成功备份：2026年3月10日。请告知负责服务器的人。'],
])('speaks the language of the user: %s', async (locale, text) => {
  expect(locales).toContain(locale)
  screen.locale = locale
  for (const name of ['home.ok', 'cloud.ok']) await writeFile(path.join(folder, name), '2026-03-09T18:00:00Z\n')
  expect(await shown()).toContain(text)
})

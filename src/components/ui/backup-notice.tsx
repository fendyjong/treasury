import { getFormatter, getTranslations } from 'next-intl/server'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/

/** The time in a file of the backup service; null when it is missing, is no time, or lies more than an hour ahead. */
async function readTime(folder: string, name: string, now: number) {
  const text = await readFile(path.join(/* turbopackIgnore: true */ folder, name), 'utf8').catch(() => '')
  const line = text.trim()
  const time = TIME.test(line) ? Date.parse(line) : NaN
  return Number.isNaN(time) || time > now + HOUR ? null : time
}

async function readState(folder: string) {
  const now = Date.now()
  const [homeOk, cloudOk, homeVerified, cloudVerified, installed] = await Promise.all(
    ['home.ok', 'cloud.ok', 'home.verified', 'cloud.verified', 'installed'].map((name) => readTime(folder, name, now))
  )
  // A new or a restored server has two days to make its first backups and trials.
  const missingCounts = installed === null || now - installed > 2 * DAY
  const bad = (time: number | null, days: number) => (time === null ? missingCounts : now - time > days * DAY)

  return {
    stale: bad(homeOk, 3) || bad(cloudOk, 3) || bad(homeVerified, 40) || bad(cloudVerified, 40),
    lastGood: homeOk === null || cloudOk === null ? null : new Date(Math.min(homeOk, cloudOk)),
  }
}

/** Tells every user when the backups stopped working: the person who runs the server may not be looking. */
export async function BackupNotice() {
  const folder = process.env.BACKUP_STATE_DIR
  if (!folder) return null
  const { stale, lastGood } = await readState(folder)
  if (!stale) return null

  const t = await getTranslations('common')
  const format = await getFormatter()
  const date = lastGood ? format.dateTime(lastGood, { dateStyle: 'long', timeZone: process.env.TZ || 'UTC' }) : '–'
  return (
    <p
      role="status"
      className="mb-8 rounded-lg bg-amber-400/20 px-4 py-3 text-sm/6 text-amber-800 dark:bg-amber-400/10 dark:text-amber-400"
    >
      {t('backupStale', { date })}
    </p>
  )
}

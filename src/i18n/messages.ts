import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Locale } from './locales'

const folder = path.join(process.cwd(), 'messages')

/** Every namespace of one language: the content of each messages/<language>/<namespace>.json under its name. */
export async function loadMessages(locale: Locale): Promise<Record<string, Record<string, unknown>>> {
  const files = (await readdir(path.join(folder, locale))).filter((file) => file.endsWith('.json'))
  const entries = files.map(async (file) => [
    path.basename(file, '.json'),
    JSON.parse(await readFile(path.join(folder, locale, file), 'utf8')),
  ])
  return Object.fromEntries(await Promise.all(entries))
}

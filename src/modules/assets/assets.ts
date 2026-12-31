import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, requireUser } from '@/modules/access/check'
import { keyFor } from '@/modules/access/secret-box'
import { cleanText } from '@/modules/access/username'
import { taxpayersInReach } from '@/modules/books/ledger'
import { parseAmount } from '@/modules/books/money'
import { isDay, settingsOf, today } from '@/modules/books/today'
import { isId, type Reader } from '@/modules/books/visible'
import type { Transaction } from 'kysely'
import { createHmac, randomUUID } from 'node:crypto'
import 'server-only'

type Read = (text: string, day?: string) => string | undefined

const upTo =
  (most: number): Read =>
  (text) =>
    [...text].length <= most ? text : undefined

const readYear: Read = (text, day) =>
  /^\d{4}$/.test(text) && text >= '1900' && (!day || text <= day.slice(0, 4)) ? text : undefined

function readPlace(text: string) {
  const found = /^(-?\d{1,3}(?:\.\d{1,7})?) *, *(-?\d{1,3}(?:\.\d{1,7})?)$/.exec(text)
  if (!found || Math.abs(Number(found[1])) > 90 || Math.abs(Number(found[2])) > 180) return undefined
  return `${found[1]},${found[2]}`
}

/**
 * The rule of each field that is a text, in the order in which a refusal names them. A rule gets the trimmed text, and
 * the current day when it is saved and not only read; it gives what is stored, or undefined for a text it refuses.
 */
const rules = {
  name: upTo(200),
  year: readYear,
  group: upTo(100),
  status: upTo(100),
  documentType: upTo(200),
  documentNumber: upTo(200),
  documentPlace: upTo(200),
  quantity: (text) => parseAmount(text)?.replace(/\.?0+$/, ''),
  unit: upTo(50),
  country: (text) => (/^[A-Za-z]{2}$/.test(text) ? text.toUpperCase() : undefined),
  place: readPlace,
  checkedOn: (text, day) => (isDay(text) && (!day || text <= day) ? text : undefined),
  checkedBy: upTo(100),
  taxNumber: upTo(100),
  taxName: upTo(200),
  taxAddress: upTo(500),
  notes: upTo(5000),
} satisfies Record<string, Read>

export type TextField = keyof typeof rules
export type AssetField = TextField | 'assessed'
export const textFields = Object.keys(rules) as TextField[]

/** What describes an asset. `assessed` holds an amount for each year that has one. */
export type AssetRecord = { name: string; year: string } & Record<
  Exclude<TextField, 'name' | 'year'>,
  string | null
> & {
    assessed: Record<string, string>
  }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Undefined for anything but an object from a year to an amount. An empty amount takes its year out. */
function readAssessed(value: unknown, day?: string) {
  if (!isObject(value)) return undefined
  const assessed: Record<string, string> = {}
  for (const [year, typed] of Object.entries(value)) {
    if (typeof typed !== 'string' || !readYear(year, day)) return undefined
    if (!typed.trim()) continue
    const amount = parseAmount(typed)
    if (!amount) return undefined
    assessed[year] = amount
  }
  return assessed
}

/**
 * A record from what a browser sent, with the current day, or from what is stored, without it. A field that is missing
 * is empty, and one that has no rule is left out. A refusal names the first field that breaks its rule.
 */
export function readRecord(
  raw: Record<string, unknown>,
  day?: string
): { ok: true; record: AssetRecord } | { ok: false; field: AssetField } {
  const texts: Partial<Record<TextField, string | null>> = {}
  for (const field of textFields) {
    const value = raw[field] ?? ''
    if (typeof value !== 'string') return { ok: false, field }
    const text = cleanText(value)
    const kept = text ? rules[field](text, day) : field === 'name' || field === 'year' ? undefined : null
    if (kept === undefined) return { ok: false, field }
    texts[field] = kept
  }
  const assessed = readAssessed(raw.assessed ?? {}, day)
  if (!assessed) return { ok: false, field: 'assessed' }
  return { ok: true, record: { ...texts, assessed } as AssetRecord }
}

function parsed(data: string) {
  try {
    const value: unknown = JSON.parse(data)
    return isObject(value) ? value : null
  } catch {
    return null
  }
}

/** An asset that went from the books of one taxpayer into those of another; `on` is its first day in the new ones. */
export type Pass = { from: string; to: string; on: string }

function readPass(raw: Record<string, unknown> | null): Pass | null {
  if (!isObject(raw?.passed)) return null
  const { from, to, on } = raw.passed
  if (typeof from !== 'string' || typeof to !== 'string' || !isId(from) || !isId(to) || !isDay(on)) return null
  return { from, to, on }
}

/** The pass that a stored version is, or null. */
const passOf = (data: string) => readPass(parsed(data))
const passesIn = (versions: { data: string }[]) => versions.flatMap(({ data }) => passOf(data) ?? [])

/** The record of a stored version, or null when it is not one that a save or a pass could have written. */
function recordOf(data: string): AssetRecord | null {
  const raw = parsed(data)
  if (!raw || (raw.broken !== undefined && !isVersion(raw.broken))) return null
  if (raw.passed !== undefined && !readPass(raw)) return null
  const read = readRecord(raw)
  return read.ok ? read.record : null
}

const isVersion = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0

type Version = {
  version: number
  data: string
  saved_by: string
  saved_at: Date
  previous: Buffer | null
  /** Whose books the asset left with this version; null when it is no pass. */
  passed_from: string | null
  fingerprint: Buffer
}
type Asset = { id: string; taxpayer_id: string; current_version: number; seal: Buffer }

const hmac = (...lines: (string | number)[]) =>
  createHmac('sha256', keyFor('asset-history')).update(lines.join('\n')).digest()

// `passed_from` is not in it, because `data` says the same: `faultOf` compares the two.
const fingerprintOf = (asset: string, { previous, version, saved_by, saved_at, data }: Omit<Version, 'fingerprint'>) =>
  hmac(previous?.toString('hex') ?? '', asset, version, saved_by, saved_at.toISOString(), data)

const sealOf = ({ id, taxpayer_id, current_version }: Omit<Asset, 'seal'>, fingerprint: Buffer) =>
  hmac('seal', id, taxpayer_id, current_version, fingerprint.toString('hex'))

/** An asset with all its versions, oldest first, in one query: a save at the same moment is there whole or not at all. */
async function stored(on: Reader, id: string) {
  const rows = await on
    .selectFrom('assets')
    .leftJoin('asset_versions', 'asset_id', 'assets.id')
    .leftJoin('users', 'users.id', 'saved_by')
    .select(['assets.id', 'taxpayer_id', 'current_version', 'seal'])
    .select(['version', 'data', 'saved_by', 'saved_at', 'previous', 'fingerprint', 'display_name as savedBy'])
    .select('passed_from')
    .where('assets.id', '=', id)
    .orderBy('version')
    .execute()
  if (rows.length === 0) return null
  const [{ taxpayer_id, current_version, seal }] = rows
  const asset: Asset = { id, taxpayer_id, current_version, seal }
  // An asset without any version has one row, whose columns of a version are null.
  const versions = rows.filter((row) => row.version !== null) as (Version & { savedBy: string })[]
  return { asset, versions }
}

/** The first version that does not fit the history, or null when all of it does. */
function faultOf({ asset, versions }: { asset: Asset; versions: Version[] }): number | null {
  let last: Buffer | null = null
  let next = 1
  for (const row of versions) {
    const fits =
      row.version === next &&
      next <= asset.current_version &&
      (last ? row.previous?.equals(last) : row.previous === null) &&
      row.passed_from === (passOf(row.data)?.from ?? null) &&
      row.fingerprint.equals(fingerprintOf(asset.id, row))
    if (!fits) break
    last = row.fingerprint
    next += 1
  }
  const isWhole =
    last && next > versions.length && next > asset.current_version && asset.seal.equals(sealOf(asset, last))
  const known = versions.map(({ data }) => parsed(data)?.broken).filter(isVersion)
  return isWhole && known.length === 0 ? null : Math.min(...(isWhole ? [] : [next]), ...known)
}

/** For this part's own code: it asks for no permission. */
export async function checkChain(id: string): Promise<number | null> {
  const found = await stored(db, id)
  return found && faultOf(found)
}

const newest = (versions: { data: string }[]) =>
  versions.map(({ data }) => recordOf(data)).findLast((one) => one) ?? null

async function addVersion(trx: Transaction<DB>, asset: Omit<Asset, 'seal'>, row: Omit<Version, 'fingerprint'>) {
  const fingerprint = fingerprintOf(asset.id, row)
  const seal = sealOf(asset, fingerprint)
  await trx
    .insertInto('assets')
    .values({ ...asset, seal })
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet({ taxpayer_id: asset.taxpayer_id, current_version: asset.current_version, seal })
    )
    .execute()
  await trx
    .insertInto('asset_versions')
    .values({ asset_id: asset.id, ...row, fingerprint })
    .execute()
}

type Found = NonNullable<Awaited<ReturnType<typeof stored>>>

/** Waits until nobody else changes the asset, and keeps others waiting until the transaction ends. */
async function lockAsset(trx: Transaction<DB>, id: string) {
  await trx.selectFrom('assets').select('id').where('id', '=', id).forUpdate().execute()
  return stored(trx, id)
}

/** Adds the version after the last one, to an asset that is locked. With a pass the asset goes into its new books. */
async function addNext(
  trx: Transaction<DB>,
  found: Found,
  saved_by: string,
  record: AssetRecord | null,
  passed?: Pass
) {
  const { asset, versions } = found
  const last = versions.at(-1)
  const version = Math.max(asset.current_version, last?.version ?? 0) + 1
  // Neither a save nor a pass may cover up what does not fit.
  const broken = faultOf(found)
  const data = JSON.stringify({ ...record, ...(passed && { passed }), ...(broken !== null && { broken }) })
  await addVersion(
    trx,
    { id: asset.id, taxpayer_id: passed?.to ?? asset.taxpayer_id, current_version: version },
    {
      version,
      data,
      saved_by,
      saved_at: new Date(),
      previous: last?.fingerprint ?? null,
      passed_from: passed?.from ?? null,
    }
  )
}

/** Makes an asset inside the transaction of the entry that names it. The caller has asked for `assets.asset.create`. */
export async function addAsset(trx: Transaction<DB>, taxpayer_id: string, saved_by: string, record: AssetRecord) {
  const id = randomUUID()
  const data = JSON.stringify(record)
  const row = { version: 1, data, saved_by, saved_at: new Date(), previous: null, passed_from: null }
  await addVersion(trx, { id, taxpayer_id, current_version: 1 }, row)
  return id
}

/**
 * Passes an asset with its history and its files into the books of another taxpayer. It asks for no permission: the
 * caller has asked, and in the same transaction books the lines that move the cost, dated `on` in both books and each
 * naming the asset.
 */
export async function passAsset(trx: Transaction<DB>, id: string, { by, ...passed }: Pass & { by: string }) {
  const found = await lockAsset(trx, id)
  if (found?.asset.taxpayer_id !== passed.from) throw new Error('the asset is not in these books')
  if (passed.to === passed.from) throw new Error('the asset is in these books already')
  if (!isDay(passed.on)) throw new Error('no day')
  // Otherwise two books could each hold the asset at the end of one year, or neither.
  const last = passesIn(found.versions).at(-1)
  if (last && passed.on < last.on) throw new Error('the asset came into these books later')
  await addNext(trx, found, by, newest(found.versions), passed)
}

export type AssetAnswer =
  { ok: true } | { ok: false; error: 'denied' | 'asset.stale' | 'asset.invalid'; field?: AssetField }

/** Stores the next version of an asset; nothing when the fields say what is shown already. */
export async function saveAsset(id: string, basedOn: number, fields: Record<string, unknown>): Promise<AssetAnswer> {
  const user = await requireUser()
  const taxpayer = await taxpayerOf(id)
  if (!taxpayer || !(await can('assets.asset.edit', { taxpayer }))) return { ok: false, error: 'denied' }
  const day = today((await householdOf(taxpayer)).zone)

  return db.transaction().execute(async (trx) => {
    const found = (await lockAsset(trx, id))!
    const { asset, versions } = found
    // It passed into other books meanwhile, and nobody asked whether the user may change it there.
    if (asset.taxpayer_id !== taxpayer) return { ok: false, error: 'denied' }
    const shown = newest(versions)
    if (!shown) return { ok: false, error: 'denied' }
    if (asset.current_version !== basedOn) return { ok: false, error: 'asset.stale' }
    const read = readRecord(fields, day)
    if (!read.ok) return { ok: false, error: 'asset.invalid', field: read.field }
    if (JSON.stringify(read.record) === JSON.stringify(shown)) return { ok: true }

    await addNext(trx, found, user.id, read.record)
    return { ok: true }
  })
}

/**
 * The taxpayer stored on an asset, or null. It asks for no permission: the caller asks with what it gives. With a
 * transaction the asset cannot pass into other books before that ends.
 */
export async function taxpayerOf(id: string, trx?: Transaction<DB>) {
  if (!isId(id)) return null
  const its = (trx ?? db).selectFrom('assets').select('taxpayer_id').where('id', '=', id)
  const found = await (trx ? its.forShare() : its).executeTakeFirst()
  return found?.taxpayer_id ?? null
}

async function householdOf(taxpayer: string) {
  const { country, ...found } = await db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'household_id')
    .leftJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    // The currency is null while the books are not open.
    .select(['taxpayers.name', 'households.name as household', 'country', 'currency'])
    .where('taxpayers.id', '=', taxpayer)
    .executeTakeFirstOrThrow()
  return { ...found, country, zone: settingsOf(country).zone }
}

const mayView = async (taxpayer: string) => isId(taxpayer) && can('assets.asset.view', { taxpayer })

/** What the pages need to know of a taxpayer; null for a user who may not view its assets. */
export const ownerOf = async (taxpayer: string) => ((await mayView(taxpayer)) ? householdOf(taxpayer) : null)

/** Every taxpayer whose assets the signed-in user may view. */
export async function ownersToView() {
  const taxpayers = await taxpayersInReach()
  const owners = await Promise.all(taxpayers.map(async (id) => ({ id, owner: await ownerOf(id) })))
  return owners.flatMap(({ id, owner }) => (owner ? [{ id, ...owner }] : []))
}

/** `passes` are those the asset made, oldest first, up to and with the last one out of the books it is asked for. */
export type NamedAsset = { id: string; record: AssetRecord | null; passes: Pass[] }

/**
 * What the books of a taxpayer have of an asset: every version while it is in them, and else the versions before its last
 * pass out of them, with that pass as `out`. Null when it never was in them.
 */
function partOf<V extends Pick<Version, 'data' | 'passed_from'>>(taxpayer: string, holder: string, versions: V[]) {
  if (holder === taxpayer) return { own: versions, out: null }
  const last = versions.findLastIndex(
    ({ data, passed_from }) => passed_from === taxpayer && passOf(data)?.from === taxpayer
  )
  return last < 0 ? null : { own: versions.slice(0, last), out: versions[last] }
}

/** Whether an asset was in the books of a taxpayer at the end of a day. The asset comes from `assetsOf` of that one. */
export function isHeldAt({ passes }: Pick<NamedAsset, 'passes'>, taxpayer: string, day: string) {
  if (passes.length === 0) return true
  return (passes.findLast(({ on }) => on <= day)?.to ?? passes[0].from) === taxpayer
}

/** Every version, oldest first, of each asset that is or was in the books of a taxpayer. */
const versionsOf = (on: Reader, taxpayer: string) =>
  on
    .selectFrom('assets')
    .leftJoin('asset_versions', 'asset_id', 'assets.id')
    .select(['assets.id', 'taxpayer_id', 'data', 'passed_from'])
    .where((where) =>
      where.or([
        where('taxpayer_id', '=', taxpayer),
        where(
          'assets.id',
          'in',
          where.selectFrom('asset_versions').select('asset_id').where('passed_from', '=', taxpayer)
        ),
      ])
    )
    .orderBy('version')
    .execute()

/**
 * The id of each asset that is or was in the books of a taxpayer, whether it is there now, and the day of its last pass
 * or null. It asks for no permission: the caller has asked.
 */
export async function assetsIn(on: Reader, taxpayer: string) {
  return [...Map.groupBy(await versionsOf(on, taxpayer), ({ id }) => id)].map(([id, all]) => ({
    id,
    isIn: all[0].taxpayer_id === taxpayer,
    lastPass: all.flatMap(({ data }) => (data === null ? [] : (passOf(data) ?? []))).at(-1)?.on ?? null,
  }))
}

/**
 * The assets that are or were in the books of a taxpayer by name and year, those that cannot be read last; none for a
 * user who may not view them. One that left is as these books last had it.
 */
export async function assetsOf(taxpayer: string): Promise<NamedAsset[]> {
  if (!(await mayView(taxpayer))) return []
  const rows = await versionsOf(db, taxpayer)
  return [...Map.groupBy(rows, ({ id }) => id)]
    .flatMap(([id, all]) => {
      const versions = all.flatMap(({ data, passed_from }) => (data === null ? [] : [{ data, passed_from }]))
      const part = partOf(taxpayer, all[0].taxpayer_id, versions)
      if (!part) return []
      const { own, out } = part
      return [{ id, record: newest(own), passes: passesIn(out ? [...own, out] : own) }]
    })
    .sort(({ id, record }, { id: otherId, record: other }) => {
      if (!record || !other) return Number(!record) - Number(!other) || id.localeCompare(otherId)
      return record.name.localeCompare(other.name) || record.year.localeCompare(other.year) || id.localeCompare(otherId)
    })
}

/**
 * An asset with its history, newest version first; null when it never was in this taxpayer's books or the user may not
 * view them. Of one that left, these books have what was there before, and nothing says what came after.
 */
export async function assetOf(taxpayer: string, id: string) {
  if (!isId(id) || !(await mayView(taxpayer))) return null
  const found = await stored(db, id)
  const part = found && partOf(taxpayer, found.asset.taxpayer_id, found.versions)
  if (!part) return null
  const { own, out } = part
  const records = new Map(own.map(({ version, data }) => [version, recordOf(data)]))
  const nameOf = await namesOf(passesIn(out ? [...own, out] : own).flatMap(({ from, to }) => [from, to]))
  const shown = (pass: Pass | null) => pass && { from: nameOf(pass.from), to: nameOf(pass.to), on: pass.on }
  const fault = faultOf(found)
  return {
    id,
    version: out ? (own.at(-1)?.version ?? out.version - 1) : found.asset.current_version,
    record: newest(own),
    /** The first version that does not fit, or null. */
    broken: fault !== null && out && fault > out.version ? null : fault,
    /** Into whose books it went and when; null while it is in these. */
    passed: out && shown(passOf(out.data)),
    versions: own
      .map(({ version, savedBy, saved_at, data }) => ({
        version,
        savedBy,
        at: saved_at,
        record: records.get(version) ?? null,
        before: records.get(version - 1) ?? null,
        passed: shown(passOf(data)),
      }))
      .reverse(),
  }
}

/** What gives a taxpayer by its id with its name, which is the id where there is no such taxpayer. */
async function namesOf(ids: string[]) {
  const found = ids.length
    ? await db.selectFrom('taxpayers').select(['id', 'name']).where('id', 'in', ids).execute()
    : []
  const names = new Map(found.map(({ id, name }) => [id, name]))
  return (id: string) => ({ id, name: names.get(id) ?? id })
}

/** How an asset is named where nothing else tells it from another one. `t` is the screen text `assets`. */
export function labelOf(
  { id, record }: Pick<NamedAsset, 'id' | 'record'>,
  t: (key: 'unreadable', values: { id: string }) => string
) {
  if (!record) return t('unreadable', { id })
  return `${record.name} (${[record.year, record.documentNumber].filter(Boolean).join(', ')})`
}

/** Writes a stored number as it can be typed: with the decimal mark of the language and nothing between thousands. */
export function numberFormat(locale: string) {
  const mark = new Intl.NumberFormat(locale).formatToParts(1.5).find(({ type }) => type === 'decimal')!.value
  return (stored: string) => stored.replace('.', mark)
}

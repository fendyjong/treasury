import { can } from '@/modules/access/check'
import { sumOf } from '@/modules/books/money'
import 'server-only'
import { assetLines, hiddenAmong, standingAt, unnamedAt } from './amounts'
import { assetsOf, type NamedAsset } from './assets'

/** The year an address asks for, from 1900 to the current one; else the last full year. */
export function listYear(asked: unknown, day: string): string {
  const current = day.slice(0, 4)
  const isYear = typeof asked === 'string' && /^\d{4}$/.test(asked) && asked >= '1900' && asked <= current
  return isYear ? asked : String(Number(current) - 1)
}

export type ListRow = NamedAsset & {
  cost: string
  amount: string
  /** The year of the sale, for an asset sold in the year of the list. */
  sold?: string
}

/** Without a group last, and what cannot be read after all others. The assets come by name already. */
const byGroup = ({ record }: ListRow, { record: other }: ListRow) =>
  Number(!record) - Number(!other) ||
  Number(!record?.group) - Number(!other?.group) ||
  (record?.group ?? '').localeCompare(other?.group ?? '')

/**
 * The assets of a taxpayer at the end of a year. `amounts` is null for a user who may not see figures; then every asset
 * is among `others`, which else has those without a row.
 */
export async function assetList(taxpayer: string, year: string) {
  const assets = await assetsOf(taxpayer)
  if (!(await can('books.report.view', { taxpayer }))) return { amounts: null, others: assets }

  const day = `${year}-12-31`
  const lines = Map.groupBy((await assetLines(taxpayer)) ?? [], ({ asset }) => asset)
  const rows = assets.flatMap((asset): ListRow[] => {
    const standing = standingAt(lines.get(asset.id) ?? [], day)
    if (standing.is === 'owned') return [{ ...asset, cost: standing.cost, amount: standing.cost }]
    if (standing.is === 'sold' && standing.year === year)
      return [{ ...asset, cost: standing.cost, amount: '0.00', sold: year }]
    return []
  })
  rows.sort(byGroup)
  const unnamed = await unnamedAt(taxpayer, day)
  const total = (figures: { cost: string; amount: string }[]) => {
    const left = unnamed.map(({ amount }) => amount)
    return {
      cost: sumOf([...figures.map(({ cost }) => cost), ...left]),
      amount: sumOf([...figures.map(({ amount }) => amount), ...left]),
    }
  }
  const listed = new Set(rows.map(({ id }) => id))
  return {
    amounts: { rows, unnamed, total: total(rows), hidden: await hiddenAmong(taxpayer, { day }) },
    others: assets.filter(({ id }) => !listed.has(id)),
  }
}

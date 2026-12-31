import { can } from '@/modules/access/check'
import type { FileOwner } from '@/modules/files/owners'
import 'server-only'
import { taxpayerOf } from './assets'

const may = async (action: string, asset: string) => {
  const taxpayer = await taxpayerOf(asset)
  return taxpayer !== null && can(action, { taxpayer })
}

/** Who may see and who may change the files of an asset. */
export const assetFiles: FileOwner = {
  mayView: (asset) => may('assets.asset.view', asset),
  mayChange: (asset) => may('assets.asset.edit', asset),
  booksOf: taxpayerOf,
}

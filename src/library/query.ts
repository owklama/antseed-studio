import type { Asset, AssetFilter, AssetSort } from './types.ts'

/** Whether a file's name or prompt holds every word typed, in any case and any order. */
export function matchesSearch(asset: Pick<Asset, 'name' | 'prompt'>, search: string): boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const text = `${asset.name} ${asset.prompt ?? ''}`.toLowerCase()
  return words.every((word) => text.includes(word))
}

export function filterAssets(assets: readonly Asset[], filter: AssetFilter = {}): Asset[] {
  const { origin = 'all', kind = 'all', search = '' } = filter
  return assets.filter(
    (asset) =>
      (origin === 'all' || asset.origin === origin) && (kind === 'all' || asset.kind === kind) && matchesSearch(asset, search),
  )
}

/** A new array in the asked order. Ties keep the newest first, then the id, so the order never flickers. */
export function sortAssets(assets: readonly Asset[], sort: AssetSort = 'newest'): Asset[] {
  const byNewest = (a: Asset, b: Asset) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const sorted = [...assets]
  if (sort === 'oldest') return sorted.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  if (sort === 'largest') return sorted.sort((a, b) => b.bytes - a.bytes || byNewest(a, b))
  return sorted.sort(byNewest)
}

export function queryAssets(assets: readonly Asset[], filter?: AssetFilter, sort?: AssetSort): Asset[] {
  return sortAssets(filterAssets(assets, filter), sort)
}

/** How many files each origin has, for the filter's labels. */
export function countByOrigin(assets: readonly Asset[]): Record<Asset['origin'] | 'all', number> {
  const counts = { all: assets.length, uploaded: 0, generated: 0, edited: 0 }
  for (const asset of assets) counts[asset.origin] += 1
  return counts
}

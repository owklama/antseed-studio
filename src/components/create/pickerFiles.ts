import { sortAssets, type Asset, type AssetKind, type AssetOrigin } from '../../library'

export type KindChoice = AssetKind | 'all'

/** What the picker lists under one tab: that origin, that kind, newest first. Pure, for the tests. */
export function pickerFiles(assets: readonly Asset[], origin: AssetOrigin, kind: KindChoice): Asset[] {
  return sortAssets(
    assets.filter((asset) => asset.origin === origin && (kind === 'all' || asset.kind === kind)),
    'newest',
  )
}

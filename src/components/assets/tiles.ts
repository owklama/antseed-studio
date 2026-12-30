import type { Asset } from '../../library/index.ts'

/** Height a row of tiles aims for, in pixels. Rows grow from it to fill the width. */
export const ROW_HEIGHT = 208

/** The narrowest and widest a tile may be drawn: a banner or a tall strip is cropped to these, not left to break a row. */
const NARROWEST = 9 / 16
const WIDEST = 21 / 9

/** Width over height of a file's tile. A file of unknown size gets the usual shape of its kind. */
export function tileRatio(asset: Pick<Asset, 'kind' | 'width' | 'height'>): number {
  if (asset.width <= 0 || asset.height <= 0) return asset.kind === 'video' ? 16 / 9 : 1
  return Math.min(WIDEST, Math.max(NARROWEST, asset.width / asset.height))
}

/**
 * The inline style that lays tiles out in justified rows with no measuring:
 * each tile starts at the row height times its shape and grows by its shape,
 * so every tile in a row ends at the same height and the row fills the width.
 */
export function tileStyle(asset: Pick<Asset, 'kind' | 'width' | 'height'>): { flexGrow: number; flexBasis: string; aspectRatio: string } {
  const ratio = tileRatio(asset)
  const rounded = Math.round(ratio * 1000) / 1000
  return { flexGrow: rounded, flexBasis: `${Math.round(ratio * ROW_HEIGHT)}px`, aspectRatio: `${rounded}` }
}

const DAY = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' })
const TIME = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' })

/** "Dec 25, 2026, 4:15 AM". */
export function formatAdded(createdAt: number): string {
  const date = new Date(createdAt)
  return `${DAY.format(date)}, ${TIME.format(date)}`
}

const LONG_DAY = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric' })

export interface DayGroup<T> {
  /** "December 23, 2026". */
  day: string
  files: T[]
}

/** Files in the order given, cut wherever the day they were added changes. */
export function groupByDay<T extends { createdAt: number }>(files: readonly T[]): DayGroup<T>[] {
  const groups: DayGroup<T>[] = []
  for (const file of files) {
    const day = LONG_DAY.format(new Date(file.createdAt))
    const last = groups.at(-1)
    if (last && last.day === day) last.files.push(file)
    else groups.push({ day, files: [file] })
  }
  return groups
}

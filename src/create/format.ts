/** The words the pages put on a tile. Pure, so the tests can read them. */
import { exact } from '../network/usdc'
import type { CreateKind } from './notes'
import type { Entry, Progress } from './store'
import { formatBytes, minutesSeconds } from '../lib/format'

/** "0:07", "12:40". */
export function elapsed(ms: number): string {
  return minutesSeconds(ms / 1000)
}

/** Where a result that is being made stands, in two or three words. */
export function phaseText(progress: Progress | null, kind: CreateKind): string {
  switch (progress?.phase) {
    case 'queued':
      return 'Queued'
    case 'downloading':
      return `Downloading ${formatBytes(progress.bytes)}`
    case 'making':
      return kind === 'image' ? 'Making the picture' : 'Making the video'
    default:
      return 'Sending'
  }
}

/** Whether money moved for something that is not in the library, as its tile says it. */
export function chargedText(entry: Pick<Entry, 'charged' | 'priceUsdc'>): string {
  if (entry.charged === 'maybe') return 'May have been charged'
  if (entry.charged === 'no') return 'Not charged'
  return `Charged ${exact(BigInt(entry.priceUsdc))}`
}

/** Width over height for a tile: the file's own, else what was asked for, else the usual shape of its kind. */
export function shapeOf(item: { kind: CreateKind; width: number | null; height: number | null; settings?: Record<string, unknown> }): number {
  if (item.width && item.height) return item.width / item.height
  const ratio = typeof item.settings?.aspectRatio === 'string' ? /^(\d+):(\d+)$/.exec(item.settings.aspectRatio) : null
  if (ratio) return Number(ratio[1]) / Number(ratio[2])
  return item.kind === 'video' ? 16 / 9 : 1
}

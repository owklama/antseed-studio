/**
 * What an edit is made from when earlier edits lie under the selected
 * seconds: the picture as the viewer shows it there. Each stretch of the
 * selection comes from the topmost delivered edit that covers it, and from
 * the original where none does, so an edit over an edit builds on the first
 * instead of ignoring it.
 *
 * Pure: the same choice the viewer makes (`resultLayerAt` in
 * components/viewer/results.ts), written here for a whole range at once.
 */
import { isLiveEdit, type EditLayer, type TimeRange } from '../studio/types'

/** A stretch of the selection that is taken from an earlier edit's finished video. */
export interface SourceSpan {
  /** The earlier edit, and its video's id in the asset library. */
  layerId: string
  assetId: string
  /** Seconds of the clip, `to` not included. */
  from: number
  to: number
  /** Where `from` is in the edit's own video, which starts at the first second that was paid for. */
  at: number
}

type Shown = EditLayer & { live: { resultId: string } }

/** An edit whose video is part of the picture: delivered, its file still here, and not switched off. */
function shows(layer: EditLayer): layer is Shown {
  return layer.enabled && isLiveEdit(layer) && layer.live.phase === 'delivered' && layer.live.resultId !== null && layer.live.missing !== true
}

/** The edit that is seen first: the highest row, and on one row the newest. */
export function topmostFirst(a: EditLayer, b: EditLayer): number {
  return b.track - a.track || b.createdAt - a.createdAt
}

/**
 * The stretches of `range` that show an earlier edit, in order, never
 * overlapping. Seconds between them show the original. Empty when the
 * selection is all original.
 */
export function sourceSpans(layers: readonly EditLayer[], range: TimeRange): SourceSpan[] {
  // Reversed first, as the viewer does: of two edits made in the same instant on one row, the later one wins.
  const shown = [...layers].reverse().filter(shows).filter((layer) => layer.start < range.end && layer.end > range.start).sort(topmostFirst)
  if (shown.length === 0) return []
  const edges = [...new Set([range.start, range.end, ...shown.flatMap((layer) => [layer.start, layer.end])])].filter((edge) => edge >= range.start && edge <= range.end).sort((a, b) => a - b)
  const spans: SourceSpan[] = []
  for (let index = 0; index + 1 < edges.length; index++) {
    const [from, to] = [edges[index], edges[index + 1]]
    const top = shown.find((layer) => from >= layer.start && from < layer.end)
    if (!top) continue
    const last = spans[spans.length - 1]
    if (last && last.layerId === top.id && last.to === from) last.to = to
    else spans.push({ layerId: top.id, assetId: top.live.resultId, from, to, at: from - top.fullStart })
  }
  return spans
}

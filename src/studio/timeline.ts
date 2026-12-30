import type { EditLayer, TimeRange } from './types'

/** Shortest edit the room will make, in seconds. Models bill whole seconds. */
export const MIN_RANGE_SECONDS = 1

/** Cuts closer than this to an existing cut or to either end are ignored. */
export const MIN_CUT_GAP_SECONDS = 0.1

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Tidy a dragged range: order its ends, round its length to whole seconds
 * (models take whole seconds and are billed that way) and keep it inside the clip.
 * Returns null when the clip is shorter than the shortest edit.
 */
export function snapRange(a: number, b: number, clipDuration: number): TimeRange | null {
  if (clipDuration < MIN_RANGE_SECONDS) return null
  const lo = clamp(Math.min(a, b), 0, clipDuration)
  const hi = clamp(Math.max(a, b), 0, clipDuration)
  const maxLength = Math.floor(clipDuration)
  const length = clamp(Math.round(hi - lo), MIN_RANGE_SECONDS, maxLength)
  const start = clamp(Math.round(lo * 10) / 10, 0, clipDuration - length)
  return { start: roundTime(start), end: roundTime(start + length) }
}

/**
 * A range for a real network edit: both ends on whole seconds, inside the
 * clip, at least one second long. A seller is paid by whole seconds of source
 * and measures the file, so the cut has to start and end on the second too.
 * Each end goes to its nearest whole second, so a dragged handle lands where
 * it was let go; the last whole second of the clip is the furthest end.
 * Returns null for a clip under a second.
 */
export function snapWholeRange(a: number, b: number, clipDuration: number): TimeRange | null {
  const lastSecond = Math.floor(clipDuration)
  if (lastSecond < MIN_RANGE_SECONDS) return null
  const start = clamp(Math.round(Math.min(a, b)), 0, lastSecond - MIN_RANGE_SECONDS)
  const end = clamp(Math.round(Math.max(a, b)), start + MIN_RANGE_SECONDS, lastSecond)
  return { start, end }
}

export function rangeLength(range: TimeRange): number {
  return roundTime(range.end - range.start)
}

export function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end
}

/** The lowest row, counting up from `from`, where a new strip fits without covering another. */
export function assignTrack(layers: readonly EditLayer[], range: TimeRange, from = 0): number {
  let track = Math.max(0, from)
  while (layers.some((layer) => layer.track === track && rangesOverlap(layer, range))) {
    track += 1
  }
  return track
}

/** How many rows the timeline needs for these layers. At least one, so there is always a row to drop onto. */
export function trackCount(layers: readonly EditLayer[]): number {
  return layers.reduce((max, layer) => Math.max(max, layer.track + 1), 1)
}

/** Add a cut, keeping the list sorted. Returns the same list when the cut is too close to another or to an end. */
export function addCut(cuts: readonly number[], time: number, clipDuration: number): number[] {
  const t = roundTime(time)
  if (t < MIN_CUT_GAP_SECONDS || t > clipDuration - MIN_CUT_GAP_SECONDS) return [...cuts]
  if (cuts.some((c) => Math.abs(c - t) < MIN_CUT_GAP_SECONDS)) return [...cuts]
  return [...cuts, t].sort((x, y) => x - y)
}

/** The pieces of the base track between cuts. */
export function segments(cuts: readonly number[], clipDuration: number): TimeRange[] {
  const edges = [0, ...cuts, clipDuration]
  const out: TimeRange[] = []
  for (let i = 0; i < edges.length - 1; i += 1) {
    out.push({ start: edges[i], end: edges[i + 1] })
  }
  return out
}

/** The piece of the base track the given time falls in. */
export function segmentAt(cuts: readonly number[], clipDuration: number, time: number): TimeRange {
  const all = segments(cuts, clipDuration)
  return all.find((s) => time >= s.start && time < s.end) ?? all[all.length - 1]
}

/** Enabled, finished layers covering a moment, lowest row first. These are what the result shows. */
export function layersAt(layers: readonly EditLayer[], time: number): EditLayer[] {
  return layers
    .filter((l) => l.enabled && l.status === 'ready' && time >= l.start && time < l.end)
    .sort((a, b) => a.track - b.track)
}

/** Avoid float noise like 4.300000000001 in stored times. */
export function roundTime(seconds: number): number {
  return Math.round(seconds * 1000) / 1000
}

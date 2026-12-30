import { MIN_TRIM_SECONDS } from '../../studio/store'
import { clamp, roundTime } from '../../studio/timeline'
import type { EditLayer, TimeRange } from '../../studio/types'

export type TrimSide = 'start' | 'end'

/** Trim handles move in tenths of a second. */
const SNAP = 10
const TOUCH = 1e-6

/**
 * How far one end of an edit may be dragged: not past the seconds it was
 * rendered for, not into a neighbour on the same lane, and not so close to its
 * other end that it drops under the shortest trim.
 */
export function trimLimits(side: TrimSide, layer: EditLayer, layers: readonly EditLayer[]): { min: number; max: number } {
  const others = layers.filter((other) => other.id !== layer.id && other.track === layer.track)
  if (side === 'start') {
    const wall = others
      .filter((other) => other.end <= layer.start + TOUCH)
      .reduce((latest, other) => Math.max(latest, other.end), layer.fullStart)
    return { min: wall, max: roundTime(layer.end - MIN_TRIM_SECONDS) }
  }
  const wall = others
    .filter((other) => other.start >= layer.end - TOUCH)
    .reduce((earliest, other) => Math.min(earliest, other.start), layer.fullEnd)
  return { min: roundTime(layer.start + MIN_TRIM_SECONDS), max: wall }
}

/** The extent an edit would have with one end dragged to `time`. Unchanged when that end has no room to move. */
export function clampTrim(side: TrimSide, time: number, layer: EditLayer, layers: readonly EditLayer[]): TimeRange {
  const { min, max } = trimLimits(side, layer, layers)
  if (min > max) return { start: layer.start, end: layer.end }
  const moved = roundTime(clamp(Math.round(time * SNAP) / SNAP, min, max))
  return side === 'start' ? { start: moved, end: layer.end } : { start: layer.start, end: moved }
}

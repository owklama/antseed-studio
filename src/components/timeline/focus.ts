import { rangesOverlap, snapRange, snapWholeRange } from '../../studio/timeline'
import type { EditLayer, TimeRange } from '../../studio/types'

/** What the pointer or the keyboard focus is on: an edit strip, or a piece of the film between cuts. */
export type HoverTarget = { kind: 'layer'; id: string } | { kind: 'segment'; start: number; end: number }

/** The extent of a strip while one of its ends is being dragged, before the store is told. */
export interface TrimPreview {
  id: string
  start: number
  end: number
}

/** The seconds everything else is dimmed around. */
export interface FocusColumn extends TimeRange {
  /** The strip the column comes from, when it comes from one. That strip is never dimmed. */
  layerId: string | null
  /** A tool is open and the column is the draft's: what lies outside goes grey as well as faint. */
  composing: boolean
}

/** Shorter than any step the timeline works in; keeps float noise from counting as overlap. */
const SLIVER = 1e-6

function extentOf(layer: EditLayer, trim: TrimPreview | null): TimeRange {
  return trim && trim.id === layer.id ? { start: trim.start, end: trim.end } : { start: layer.start, end: layer.end }
}

/**
 * The focused seconds. While an edit is being composed they are the draft's
 * and nothing else: the pointer passing over other strips must not move the
 * lit column away from what is about to change. Otherwise: what is under the
 * pointer or the keyboard focus, else the selected strip, else the draft
 * selection. Null when nothing is in focus, and then nothing is dimmed.
 */
export function focusColumn(o: {
  hover: HoverTarget | null
  trim: TrimPreview | null
  layers: readonly EditLayer[]
  selectedLayerId: string | null
  range: TimeRange | null
  /** A tool is open. */
  composing: boolean
}): FocusColumn | null {
  if (o.composing && o.range) return { start: o.range.start, end: o.range.end, layerId: null, composing: true }
  if (o.hover?.kind === 'layer') {
    const hovered = o.layers.find((l) => l.id === (o.hover as { id: string }).id)
    // A strip that has since been removed (undo) is no longer under anything.
    if (hovered) return { ...extentOf(hovered, o.trim), layerId: hovered.id, composing: false }
  }
  if (o.hover?.kind === 'segment') return { start: o.hover.start, end: o.hover.end, layerId: null, composing: false }
  const selected = o.selectedLayerId ? o.layers.find((l) => l.id === o.selectedLayerId) : undefined
  if (selected) return { ...extentOf(selected, o.trim), layerId: selected.id, composing: false }
  if (o.range) return { start: o.range.start, end: o.range.end, layerId: null, composing: false }
  return null
}

/** The seconds two spans share, or null when they only touch or miss. */
export function overlapSpan(a: TimeRange, b: TimeRange): TimeRange | null {
  const start = Math.max(a.start, b.start)
  const end = Math.min(a.end, b.end)
  return end - start > SLIVER ? { start, end } : null
}

/**
 * How a strip is lit against the focus column:
 * 'plain' as it normally looks, 'dim' when it lies outside, or the part of it
 * inside the column, which stays bright while the rest dims.
 */
export type Lighting = { kind: 'plain' } | { kind: 'dim' } | { kind: 'part'; start: number; end: number }

export function stripLighting(strip: TimeRange, column: TimeRange | null, isSource: boolean): Lighting {
  if (!column || isSource) return { kind: 'plain' }
  const shared = overlapSpan(strip, column)
  if (!shared) return { kind: 'dim' }
  const whole = shared.start - strip.start <= SLIVER && strip.end - shared.end <= SLIVER
  return whole ? { kind: 'plain' } : { kind: 'part', ...shared }
}

/** The lowest lane above `below` with nothing over these seconds. -1 for `below` means any lane above the film. */
export function freeLaneAbove(layers: readonly EditLayer[], range: TimeRange, below: number): number {
  let track = below + 1
  while (layers.some((layer) => layer.track === track && rangesOverlap(layer, range))) track += 1
  return track
}

export interface AddSlotPlan {
  /** The seconds a new edit would cover: whole seconds, inside the clip. */
  range: TimeRange
  /** The lane the slot is drawn in. */
  track: number
}

/**
 * Where the "add an effect" slot goes for some seconds of the timeline. The
 * seconds are snapped first, since that is what the new edit would get, and
 * the lane is found for the snapped seconds. Null when the clip is too short for any edit.
 */
export function planAddSlot(
  layers: readonly EditLayer[],
  seconds: TimeRange,
  below: number,
  duration: number,
  /** Real edits take whole seconds: both ends go to their nearest second. */
  whole = false,
): AddSlotPlan | null {
  const range = (whole ? snapWholeRange : snapRange)(seconds.start, seconds.end, duration)
  if (!range) return null
  return { range, track: freeLaneAbove(layers, range, below) }
}

import { MIN_RANGE_SECONDS, clamp, roundTime } from '../../studio/timeline'
import type { TimeRange } from '../../studio/types'
import { minutesSeconds } from '../../lib/format'

/*
  The Start and End fields of the selection: how a time is written in them,
  how what was typed is read back, and what the selection becomes when one of
  its ends is given a new time.
*/

/**
 * 65.43 -> "1:05.4". Minutes, seconds and tenths, as the fields show a time.
 * With `whole`, minutes and seconds only ("1:05"): a real edit starts and ends
 * on a whole second, so a tenth would always be zero.
 */
export function formatFieldTime(seconds: number, whole = false): string {
  if (whole) {
    return minutesSeconds(Math.round(Math.max(0, seconds)))
  }
  const tenths = Math.round(Math.max(0, seconds) * 10)
  const minutes = Math.floor(tenths / 600)
  const rest = tenths - minutes * 600
  return `${minutes}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`
}

/** How far the up and down arrows move a time: a tenth (a second with Shift), or with `whole` a second (five with Shift). */
export function nudgeStep(whole: boolean, shift: boolean): number {
  if (whole) return shift ? 5 : 1
  return shift ? 1 : 0.1
}

/**
 * Read a time as typed: "1:05.5", "0:07" or plain seconds ("65.5"). A comma
 * works as the decimal mark. Null for anything else, so the field can put
 * back what it had.
 */
export function parseFieldTime(text: string): number | null {
  const match = /^(?:(\d+):)?(\d+(?:[.,]\d*)?|[.,]\d+)$/.exec(text.trim())
  if (!match) return null
  const seconds = Number(match[2].replace(',', '.'))
  if (!Number.isFinite(seconds)) return null
  if (match[1] === undefined) return seconds
  // After minutes, seconds run to 59.9: "1:75" is a slip, not 2:15.
  if (seconds >= 60) return null
  return Number(match[1]) * 60 + seconds
}

export type RangeEdge = 'start' | 'end'

/**
 * Give one end of the selection a new time. That end lands where it was put,
 * to a tenth of a second, or to a whole second with `whole`. Models take whole
 * seconds, so the length is rounded to whole seconds and the other end
 * follows; a time past the other end moves the whole selection there at its
 * current length. The result always fits the clip and is never shorter than
 * the shortest edit. Null when the clip itself is too short to edit.
 */
export function moveEdge(range: TimeRange, edge: RangeEdge, time: number, clipDuration: number, whole = false): TimeRange | null {
  // On whole seconds the clip ends at its last full second.
  const limit = whole ? Math.floor(clipDuration) : clipDuration
  if (!Number.isFinite(time) || limit < MIN_RANGE_SECONDS) return null
  // A time outside the clip means its nearest end, before any length is worked out from it.
  const placed = clamp(whole ? Math.round(time) : Math.round(time * 10) / 10, 0, limit)
  const current = range.end - range.start
  const longest = Math.floor(clipDuration)

  if (edge === 'start') {
    const asked = placed < range.end ? range.end - placed : current
    const length = clamp(Math.round(asked), MIN_RANGE_SECONDS, longest)
    const start = clamp(placed, 0, limit - length)
    return { start: roundTime(start), end: roundTime(start + length) }
  }

  const asked = placed > range.start ? placed - range.start : current
  const length = clamp(Math.round(asked), MIN_RANGE_SECONDS, longest)
  const end = clamp(placed, length, limit)
  return { start: roundTime(end - length), end: roundTime(end) }
}

export function sameRange(a: TimeRange, b: TimeRange): boolean {
  return a.start === b.start && a.end === b.end
}

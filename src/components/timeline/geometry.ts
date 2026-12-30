import type { RefObject } from 'react'
import {
  MIN_RANGE_SECONDS,
  clamp,
  rangeLength,
  roundTime,
  snapRange,
  snapWholeRange,
} from '../../studio/timeline'
import type { TimeRange } from '../../studio/types'

/*
  Sizes of the timeline, in pixels. They are applied as inline styles rather
  than Tailwind classes so the scroll maths below and the layout cannot drift apart.
*/
/** The white time flag that rides on the scrub line. */
export const FLAG_HEIGHT = 26
export const SCRUB_LINE_HEIGHT = 6
/** Where the scrub line's centre sits: half a flag down, so the flag centred on it starts at the very top. */
export const SCRUB_LINE_Y = FLAG_HEIGHT / 2
/** The scrub row along the top: the line and the half flag that stands above it. */
export const SCRUB_HEIGHT = SCRUB_LINE_Y + SCRUB_LINE_HEIGHT / 2
/**
 * Space between the scrub line and the first lane, which puts the first lane
 * 32px below the top of the timeline. Not part of the scrub row, which is
 * opaque: the clear button on a selection in the top lane stands up into this space.
 */
export const LANES_PAD_TOP = 16
export const LANE_HEIGHT = 48
/** Between lanes, and between the last lane and the film. */
export const LANE_GAP = 4
export const LANE_PITCH = LANE_HEIGHT + LANE_GAP
export const FILM_HEIGHT = 48
/** Under the film, inside the scroll box: where the sideways scrollbar shows when zoomed in. */
export const BASE_PAD_BOTTOM = 6
export const BASE_HEIGHT = FILM_HEIGHT + BASE_PAD_BOTTOM
/** Lanes shown even with no edits: one empty lane above the film. */
export const MIN_LANES = 1
/** Lanes shown before they start to scroll. */
export const MAX_VISIBLE_LANES = 5
/** Space left and right of the tracks, inside the scroll box. */
export const GUTTER = 22
/**
 * The time flag is exactly two gutters wide, so it sits centred on the
 * playhead line at both ends of the clip without leaving the scroll box.
 */
export const FLAG_WIDTH = GUTTER * 2
/** Width of the gap drawn in the film strip at a cut. */
export const CUT_GAP = 3
/** Pointer travel before a press on the film strip counts as a drag. */
export const DRAG_THRESHOLD = 4

/** Play, the time pill, the cut button and the rest of the transport row. */
export const CONTROL_HEIGHT = 36
/** From the foot of the film to the top of the transport's controls. */
export const FILM_TO_CONTROLS = 20
/** From the controls to the stage's bottom edge. */
export const TRANSPORT_PAD_BOTTOM = 12
/** The film's own padding already covers the first part of the way down to the controls. */
export const TRANSPORT_PAD_TOP = FILM_TO_CONTROLS - BASE_PAD_BOTTOM
export const TRANSPORT_HEIGHT = TRANSPORT_PAD_TOP + CONTROL_HEIGHT + TRANSPORT_PAD_BOTTOM

/** Room kept for the add slot's tooltip: at least as wide as its words, so the box it is centred in always holds it. */
export const TOOLTIP_ROOM = 320

/** Tallest the tracks get before the lanes scroll. */
export const MAX_TRACKS_HEIGHT = SCRUB_HEIGHT + LANES_PAD_TOP + MAX_VISIBLE_LANES * LANE_PITCH + BASE_HEIGHT

export function xToTime(x: number, pxPerSecond: number): number {
  return pxPerSecond > 0 ? x / pxPerSecond : 0
}

/** Time under the pointer, read from where the content element sits on screen. Not clamped to the clip. */
export function timeAtClientX(clientX: number, content: Element | null, pxPerSecond: number): number {
  if (!content) return 0
  return xToTime(clientX - content.getBoundingClientRect().left, pxPerSecond)
}

/**
 * How many lanes to draw: one for every lane in use and always one spare on
 * top. The spare is where a new edit over a busy stretch goes, so the add slot
 * and the draft never have to grow the timeline under the pointer.
 */
export function laneCount(layers: readonly { track: number }[], draftTrack: number | null): number {
  const inUse = layers.reduce((most, layer) => Math.max(most, layer.track + 1), 0)
  const spare = layers.length > 0 ? 1 : 0
  return Math.max(MIN_LANES, inUse + spare, draftTrack === null ? 0 : draftTrack + 1)
}

/** Top of a track's lane inside the content. Track 0 is the lowest lane, next to the film. */
export function laneTop(track: number, lanes: number): number {
  return SCRUB_HEIGHT + LANES_PAD_TOP + (lanes - 1 - track) * LANE_PITCH
}

/**
 * A range dragged out from a fixed point. The length moves in whole seconds
 * away from the anchor, so the end that is not being dragged stays put; the
 * result still goes through `snapRange`, which has the last word.
 */
export function anchoredRange(anchor: number, moving: number, duration: number, whole = false): TimeRange | null {
  if (whole) return anchoredWholeRange(anchor, moving, duration)
  const fixed = Math.round(clamp(anchor, 0, duration) * 10) / 10
  const forward = moving >= fixed
  const room = roundTime(forward ? duration - fixed : fixed)
  const longest = Math.max(MIN_RANGE_SECONDS, Math.floor(room + 1e-6))
  const length = clamp(Math.round(Math.abs(moving - fixed)), MIN_RANGE_SECONDS, longest)
  return forward ? snapRange(fixed, fixed + length, duration) : snapRange(fixed - length, fixed, duration)
}

/**
 * The same drag for a real edit, where both ends sit on whole seconds: the
 * anchor goes to its nearest second and the other end follows the pointer a
 * second at a time, never closer than one second and never past the clip's
 * last whole second. Against either wall the range opens the only way it can.
 */
function anchoredWholeRange(anchor: number, moving: number, duration: number): TimeRange | null {
  const last = Math.floor(duration)
  if (last < MIN_RANGE_SECONDS) return null
  const fixed = clamp(Math.round(anchor), 0, last)
  const forward = fixed === 0 || (moving >= fixed && fixed < last)
  const other = forward
    ? clamp(Math.round(moving), fixed + MIN_RANGE_SECONDS, last)
    : clamp(Math.round(moving), 0, fixed - MIN_RANGE_SECONDS)
  return snapWholeRange(fixed, other, duration)
}

/**
 * A range slid to a new start without changing its length. The start is held
 * inside the clip first: `snapRange` alone would shorten a range pushed past an end.
 * With `whole`, it moves a second at a time and stops at the clip's last whole second.
 */
export function movedRange(range: TimeRange, start: number, duration: number, whole = false): TimeRange | null {
  if (whole) {
    const seconds = Math.max(MIN_RANGE_SECONDS, Math.round(range.end - range.start))
    const first = clamp(Math.round(start), 0, Math.max(0, Math.floor(duration) - seconds))
    return snapWholeRange(first, first + seconds, duration)
  }
  const length = rangeLength(range)
  const held = clamp(start, 0, Math.max(0, duration - length))
  return snapRange(held, held + length, duration)
}

const WHEEL_LINE_PX = 16
const WHEEL_PAGE_PX = 400
/** One wheel notch reports about 100px, a pinch a few px per event. Capping keeps a notch from jumping too far. */
const WHEEL_MAX_PX = 60

export function zoomAfterWheel(zoom: number, deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * WHEEL_LINE_PX : deltaMode === 2 ? deltaY * WHEEL_PAGE_PX : deltaY
  return zoom * Math.exp(-clamp(px, -WHEEL_MAX_PX, WHEEL_MAX_PX) * 0.01)
}

/**
 * Where to scroll after the scale changes so the playhead stays at the same
 * place on screen. When the playhead is out of view, the middle of the view is held instead.
 */
export function scrollAfterZoom(o: {
  playhead: number
  prevPxPerSecond: number
  nextPxPerSecond: number
  prevScrollLeft: number
  viewWidth: number
}): number {
  const playheadX = o.playhead * o.prevPxPerSecond - o.prevScrollLeft
  const inView = playheadX >= 0 && playheadX <= o.viewWidth
  const holdX = inView ? playheadX : o.viewWidth / 2
  const holdTime = xToTime(o.prevScrollLeft + holdX, o.prevPxPerSecond)
  return Math.max(0, holdTime * o.nextPxPerSecond - holdX)
}

const FOLLOW_MARGIN = 64

/**
 * While playing: when the playhead nears the right edge (or has left the view),
 * turn the page so it lands near the left. Returns null when no scroll is needed.
 */
export function followScroll(o: {
  /** Playhead position inside the scrolled content, gutter included. */
  playheadX: number
  scrollLeft: number
  viewWidth: number
  maxScrollLeft: number
}): number | null {
  const margin = Math.min(FOLLOW_MARGIN, o.viewWidth / 4)
  const onScreen = o.playheadX - o.scrollLeft
  if (onScreen >= 0 && onScreen <= o.viewWidth - margin) return null
  const target = clamp(o.playheadX - margin, 0, Math.max(0, o.maxScrollLeft))
  return Math.abs(target - o.scrollLeft) < 1 ? null : target
}

/** Scroll position that brings a lane into the space between the scrub line and the film, or null when it is there already. */
export function revealScrollTop(o: { laneTop: number; scrollTop: number; viewHeight: number }): number | null {
  const windowTop = o.scrollTop + SCRUB_HEIGHT + LANES_PAD_TOP
  const windowBottom = o.scrollTop + o.viewHeight - BASE_HEIGHT - LANE_GAP
  if (o.laneTop < windowTop) return Math.max(0, o.laneTop - SCRUB_HEIGHT - LANES_PAD_TOP)
  if (o.laneTop + LANE_HEIGHT > windowBottom) return o.laneTop + LANE_PITCH - (o.viewHeight - BASE_HEIGHT)
  return null
}

export interface TileLayout {
  count: number
  width: number
}

/** Frames across a strip: as close to the frame's own shape as fits a whole number of tiles. */
export function tileLayout(width: number, idealTileWidth: number): TileLayout {
  if (!(width > 0) || !(idealTileWidth > 0)) return { count: 0, width: 0 }
  const count = Math.max(1, Math.round(width / idealTileWidth))
  return { count, width: width / count }
}

/** Indexes of the tiles that show through a span of the strip, inclusive. `last < first` when there are none. */
export function tilesInSpan(startPx: number, endPx: number, layout: TileLayout): { first: number; last: number } {
  if (layout.count === 0 || endPx <= startPx) return { first: 0, last: -1 }
  const first = clamp(Math.floor(startPx / layout.width), 0, layout.count - 1)
  const last = clamp(Math.ceil(endPx / layout.width) - 1, 0, layout.count - 1)
  return { first, last }
}

/**
 * Which thumbnail shows a moment of the clip. Thumbnails are evenly spaced
 * frames, so the answer is the slice of the clip the moment falls in. -1 when there are none.
 */
export function thumbnailAt(time: number, duration: number, thumbnailCount: number): number {
  if (thumbnailCount <= 0 || !(duration > 0)) return -1
  return clamp(Math.floor((time / duration) * thumbnailCount), 0, thumbnailCount - 1)
}

/** The thumbnail for each tile of a strip covering `start` to `end`: each tile shows the frame at its own middle. */
export function tileThumbnails(
  start: number,
  end: number,
  tileCount: number,
  duration: number,
  thumbnailCount: number,
): number[] {
  if (thumbnailCount <= 0) return []
  const out: number[] = []
  for (let tile = 0; tile < tileCount; tile += 1) {
    const time = start + ((tile + 0.5) / tileCount) * (end - start)
    out.push(thumbnailAt(time, duration, thumbnailCount))
  }
  return out
}

/**
 * The box a tooltip is centred in: at least wide enough for its words and
 * never outside the tracks, so a tooltip over a thin slot at either end of the
 * clip stays readable and adds no scroll width.
 */
export function tooltipBox(
  anchorLeft: number,
  anchorWidth: number,
  contentWidth: number,
  minWidth: number,
): { left: number; width: number } {
  const width = Math.max(anchorWidth, minWidth)
  const centred = anchorLeft + anchorWidth / 2 - width / 2
  const lowest = -GUTTER
  const highest = Math.max(lowest, contentWidth + GUTTER - width)
  return { left: clamp(centred, lowest, highest), width }
}

export type StripDensity = 'full' | 'icon' | 'bare'

/** How much a strip's label tab can show at this width: icon and label, icon alone, or nothing. */
export function stripDensity(width: number): StripDensity {
  if (width < 24) return 'bare'
  if (width < 60) return 'icon'
  return 'full'
}

/** What every part of the tracks needs to turn seconds into pixels and back. */
export interface TrackGeometry {
  /** Clip length in seconds. */
  duration: number
  pxPerSecond: number
  /** Width of the whole clip at the current zoom. */
  contentWidth: number
  /** The element whose left edge is time zero. */
  contentRef: RefObject<HTMLDivElement | null>
}

import { X } from 'lucide-react'
import { useRef } from 'react'
import { getTool } from '../../studio/catalog'
import { formatSeconds, formatTimecode } from '../../studio/format'
import { KIND_LOOK } from '../../studio/kinds'
import { useStudio } from '../../studio/store'
import { MIN_RANGE_SECONDS, rangeLength } from '../../studio/timeline'
import type { TimeRange } from '../../studio/types'
import { IconButton } from '../../ui/Button'
import { useCoach } from './coach'
import {
  DRAFT_BORDER,
  DRAFT_MIN_WIDTH,
  draftGripHasBar,
  draftGripWidth,
  draftLabel,
  shortLength,
} from './draft'
import { LANE_HEIGHT, anchoredRange, laneTop, movedRange, timeAtClientX, type TrackGeometry } from './geometry'
import { selectDraftTrack } from './selectors'

/** How far an end's drag target reaches outside the strip, and past its grip on the inside. */
const END_OUTSIDE = 4
const END_INSIDE = 2
/** Between a grip and the words in the middle. */
const LABEL_PAD = 6

interface DraftStripProps extends TrackGeometry {
  /** Lanes drawn, so the draft can find its own. */
  lanes: number
}

/**
 * The seconds picked for the next edit, drawn in the lane the edit would land
 * in: an accent outline around a dark middle that names the tool and the
 * length, with a grip at each end. Drag the middle to move it, a grip to resize it.
 */
export function DraftStrip({ lanes, ...geometry }: DraftStripProps) {
  const { duration, pxPerSecond, contentRef } = geometry
  const range = useStudio((s) => s.range)
  const track = useStudio(selectDraftTrack)
  const activeTool = useStudio((s) => s.activeTool)
  const setRange = useStudio((s) => s.setRange)
  // Seconds between the pointer and the start of the range when the middle was grabbed.
  const grab = useRef<number | null>(null)
  if (!range || track === null) return null

  const left = range.start * pxPerSecond
  const width = Math.max(DRAFT_MIN_WIDTH, (range.end - range.start) * pxPerSecond)
  const fits = draftLabel(width)
  const seconds = rangeLength(range)
  const ToolIcon = activeTool ? KIND_LOOK[activeTool].icon : null

  return (
    <div
      role="group"
      aria-label={`Selection, ${formatSeconds(seconds)}`}
      // Above the strips, below the film and the scrub line it scrolls under.
      className="absolute z-[1] rounded-[10px] border-2 border-seed bg-panel"
      style={{ left, width, top: laneTop(track, lanes), height: LANE_HEIGHT }}
    >
      <div
        className="absolute inset-0 flex cursor-grab touch-none items-center justify-center gap-1.5 text-[13px] leading-4 font-semibold text-paper active:cursor-grabbing"
        style={{ paddingInline: draftGripWidth(width) + LABEL_PAD }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          grab.current = timeAtClientX(event.clientX, contentRef.current, pxPerSecond) - range.start
        }}
        onPointerMove={(event) => {
          if (grab.current === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return
          // The tip said the strip can be dragged; dragging it shows that has landed.
          useCoach.getState().dismiss()
          const start = timeAtClientX(event.clientX, contentRef.current, pxPerSecond) - grab.current
          const next = movedRange(range, start, duration, useStudio.getState().wholeSeconds)
          if (next) setRange(next)
        }}
        onPointerUp={() => {
          grab.current = null
        }}
        onPointerCancel={() => {
          grab.current = null
        }}
      >
        {ToolIcon && activeTool ? (
          <>
            {fits !== 'bare' && <ToolIcon size={14} aria-hidden="true" className="shrink-0" />}
            {(fits === 'name' || fits === 'full') && <span className="truncate">{getTool(activeTool).label}</span>}
            {fits === 'full' && <span className="tnum shrink-0 text-paper/60">{shortLength(seconds)}</span>}
          </>
        ) : (
          // Seconds picked before any tool: only the length to say.
          fits !== 'bare' && (
            <span className="tnum truncate">{fits === 'icon' ? shortLength(seconds) : formatSeconds(seconds)}</span>
          )
        )}
      </div>
      <End side="start" range={range} width={width} {...geometry} />
      <End side="end" range={range} width={width} {...geometry} />
      <IconButton
        label="Clear selection"
        shape="round"
        // White, like the button that removes a cut: on the accent it would be lost against the grip under it.
        className="absolute -top-[9px] -right-[9px] size-[18px]! bg-paper! text-on-paper!"
        onClick={() => setRange(null)}
      >
        <X size={11} strokeWidth={2.5} aria-hidden="true" />
      </IconButton>
    </div>
  )
}

interface EndProps extends TrackGeometry {
  side: 'start' | 'end'
  range: TimeRange
  /** Drawn width of the strip. */
  width: number
}

/** One end of the draft: an accent grip to pull. Also a slider, so the selection can be resized from the keyboard. */
function End({ side, range, width, duration, pxPerSecond, contentRef }: EndProps) {
  const setRange = useStudio((s) => s.setRange)
  // The opposite end, fixed when the drag starts. Dragging past it flips the range, and this must not flip with it.
  const anchor = useRef<number | null>(null)
  const value = side === 'start' ? range.start : range.end
  const opposite = side === 'start' ? range.end : range.start

  const nudge = (seconds: number) => {
    const moved = value + seconds
    // Keys resize only; they stop at one second rather than flipping over the other end.
    const length = side === 'start' ? opposite - moved : moved - opposite
    if (length < MIN_RANGE_SECONDS - 1e-6 || moved < -1e-6 || moved > duration + 1e-6) return
    const next = anchoredRange(opposite, moved, duration, useStudio.getState().wholeSeconds)
    if (!next) return
    useCoach.getState().dismiss()
    setRange(next)
  }

  const grip = draftGripWidth(width)
  // The drag target is wider than the grip: out past the border, and a little into the middle where there is room.
  const outside = -(END_OUTSIDE + DRAFT_BORDER)
  const inside = -Math.min(END_INSIDE, Math.max(0, width / 2 - DRAFT_BORDER - grip))

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={side === 'start' ? 'Selection start' : 'Selection end'}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={value}
      aria-valuetext={formatTimecode(value)}
      // The corners follow the inside of the strip's border. The focus ring is white: the accent would vanish against the grip.
      className={`absolute inset-y-0 flex cursor-ew-resize touch-none items-center justify-center bg-seed focus-visible:outline-paper ${
        side === 'start' ? 'left-0 rounded-l-[8px]' : 'right-0 rounded-r-[8px]'
      }`}
      style={{ width: grip }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        anchor.current = opposite
      }}
      onPointerMove={(event) => {
        if (anchor.current === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        useCoach.getState().dismiss()
        const moving = timeAtClientX(event.clientX, contentRef.current, pxPerSecond)
        const next = anchoredRange(anchor.current, moving, duration, useStudio.getState().wholeSeconds)
        if (next) setRange(next)
      }}
      onPointerUp={() => {
        anchor.current = null
      }}
      onPointerCancel={() => {
        anchor.current = null
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        nudge(event.key === 'ArrowLeft' ? -1 : 1)
      }}
    >
      <span
        aria-hidden="true"
        className="absolute -inset-y-0.5"
        style={side === 'start' ? { left: outside, right: inside } : { right: outside, left: inside }}
      />
      {draftGripHasBar(width) && <span aria-hidden="true" className="h-3.5 w-0.5 rounded-full bg-on-seed" />}
    </div>
  )
}

/** The same seconds marked on the film strip, so it is clear which footage is selected. */
export function DraftFilmTint({ pxPerSecond }: { pxPerSecond: number }) {
  const range = useStudio((s) => s.range)
  // While a tool is open these seconds are the lit column, which marks them better than a tint would.
  const composing = useStudio((s) => s.activeTool !== null)
  if (!range || composing) return null
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 border-y-2 border-seed bg-seed/12"
      style={{ left: range.start * pxPerSecond, width: Math.max(2, (range.end - range.start) * pxPerSecond) }}
    />
  )
}

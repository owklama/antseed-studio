import { X } from 'lucide-react'
import { memo, useMemo, useRef, useState } from 'react'
import { formatClock } from '../../studio/format'
import { useStudio } from '../../studio/store'
import { clamp, segmentAt, segments } from '../../studio/timeline'
import { IconButton } from '../../ui/Button'
import { DraftFilmTint } from './DraftStrip'
import {
  BASE_PAD_BOTTOM,
  CUT_GAP,
  DRAG_THRESHOLD,
  FILM_HEIGHT,
  anchoredRange,
  thumbnailAt,
  tileLayout,
  tilesInSpan,
  timeAtClientX,
  type TrackGeometry,
} from './geometry'
import { useTimelineHover } from './hover'
import { selectAspect, selectThumbnails } from './selectors'
import { useFocusColumn } from './useFocusColumn'

/** Width of the area around a cut where its remove button shows on hover. */
const CUT_HOVER_WIDTH = 24

interface Press {
  startX: number
  /** Time under the pointer when the button went down. */
  anchor: number
  /** True once the pointer has moved far enough to be selecting a range. */
  ranging: boolean
}

/**
 * The film: the original video as a strip of frames, split at the cuts.
 * Dragging along it selects the seconds for the next edit; a plain click moves the playhead;
 * resting the pointer on a piece of it offers to add an effect to that piece.
 */
export const BaseTrack = memo(function BaseTrack({ duration, pxPerSecond, contentWidth, contentRef }: TrackGeometry) {
  const thumbnails = useStudio(selectThumbnails)
  const aspect = useStudio(selectAspect)
  const cuts = useStudio((s) => s.cuts)
  const setRange = useStudio((s) => s.setRange)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const removeCut = useStudio((s) => s.removeCut)
  const press = useRef<Press | null>(null)

  const pieces = useMemo(() => segments(cuts, duration), [cuts, duration])
  // Very tall or very wide footage would give slivers or slabs; keep frames a readable size.
  const tiles = useMemo(
    () => tileLayout(contentWidth, clamp(FILM_HEIGHT * aspect, 36, 128)),
    [contentWidth, aspect],
  )

  return (
    // Sticky and opaque: the film stays put while the lanes scroll behind it.
    <div className="sticky bottom-0 z-10 bg-panel" style={{ paddingBottom: BASE_PAD_BOTTOM }}>
      <div
        className="relative cursor-crosshair touch-none"
        style={{ height: FILM_HEIGHT }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          press.current = {
            startX: event.clientX,
            anchor: clamp(timeAtClientX(event.clientX, contentRef.current, pxPerSecond), 0, duration),
            ranging: false,
          }
        }}
        onPointerMove={(event) => {
          const current = press.current
          if (!current) {
            // No button down: the piece of film under the pointer becomes the focus.
            const time = clamp(timeAtClientX(event.clientX, contentRef.current, pxPerSecond), 0, duration)
            const piece = segmentAt(cuts, duration, time)
            useTimelineHover.getState().enter({ kind: 'segment', start: piece.start, end: piece.end })
            return
          }
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          if (!current.ranging && Math.abs(event.clientX - current.startX) < DRAG_THRESHOLD) return
          current.ranging = true
          // Selecting seconds by hand: the offer to add an effect to the whole piece steps aside.
          useTimelineHover.getState().clear()
          const moving = timeAtClientX(event.clientX, contentRef.current, pxPerSecond)
          const next = anchoredRange(current.anchor, moving, duration, useStudio.getState().wholeSeconds)
          // A selection drawn by hand on the film starts from the lowest lane again.
          if (next) setRange(next, 0)
        }}
        onPointerUp={() => {
          const current = press.current
          press.current = null
          if (current && !current.ranging) setPlayhead(current.anchor)
        }}
        onPointerCancel={() => {
          press.current = null
        }}
        onPointerLeave={() => useTimelineHover.getState().leave()}
      >
        {pieces.map((piece) => {
          // Whole pixels, so neighbouring frames meet without hairlines of background between them.
          const left = Math.round(piece.start * pxPerSecond + (piece.start > 0 ? CUT_GAP / 2 : 0))
          const right = Math.round(piece.end * pxPerSecond - (piece.end < duration ? CUT_GAP / 2 : 0))
          const span = thumbnails.length > 0 ? tilesInSpan(left, right, tiles) : { first: 0, last: -1 }
          const frames = []
          for (let tile = span.first; tile <= span.last; tile += 1) {
            const tileLeft = Math.round(tile * tiles.width)
            const tileRight = Math.round((tile + 1) * tiles.width)
            const middle = ((tile + 0.5) / tiles.count) * duration
            frames.push(
              <img
                key={tile}
                src={thumbnails[thumbnailAt(middle, duration, thumbnails.length)]}
                alt=""
                draggable={false}
                // max-w-none: the reset caps images at their box's width, which would squash frames in a short piece.
                className="pointer-events-none absolute inset-y-0 h-full max-w-none object-cover"
                style={{ left: tileLeft - left, width: tileRight - tileLeft }}
              />,
            )
          }
          return (
            <div
              key={piece.start}
              // Before its frames arrive the film is still the heaviest thing here: a step lighter than the lanes.
              className="absolute inset-y-0 overflow-hidden rounded-strip bg-hover"
              style={{ left, width: Math.max(0, right - left) }}
            >
              {frames}
            </div>
          )
        })}

        <FilmDim pxPerSecond={pxPerSecond} contentWidth={contentWidth} />
        <DraftFilmTint pxPerSecond={pxPerSecond} />

        {cuts.map((time) => (
          // The area around the cut is part of the film, so a press on it still scrubs or
          // selects. Only the button, which shows while the area is hovered, takes the press.
          <div
            key={time}
            className="group absolute inset-y-0 flex -translate-x-1/2 items-center justify-center"
            style={{ left: time * pxPerSecond, width: CUT_HOVER_WIDTH }}
          >
            <IconButton
              label={`Remove cut at ${formatClock(time)}`}
              shape="round"
              // Out of the pointer's way until it shows, so a tap on a touch screen cannot hit an unseen button.
              className="pointer-events-none size-5! bg-paper! text-on-paper! opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => removeCut(time)}
            >
              <X size={12} strokeWidth={2.5} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
      </div>
    </div>
  )
})

/**
 * Dims the film outside the focus column by laying the stage's own colour over
 * it, and greys it too while an edit is being composed. A veil rather than
 * opacity on the frames, so the frames never re-render for a hover. Kept
 * mounted and faded, with its last shape, so it eases out as well as in.
 */
function FilmDim({ pxPerSecond, contentWidth }: { pxPerSecond: number; contentWidth: number }) {
  const column = useFocusColumn()
  // The last column seen, remembered so the veil keeps its shape and its grey while it fades out.
  const [last, setLast] = useState({ start: 0, end: 0, composing: false })
  if (column && (column.start !== last.start || column.end !== last.end || column.composing !== last.composing)) {
    setLast({ start: column.start, end: column.end, composing: column.composing })
  }
  const { start, end, composing } = column ?? last
  const veil = `pointer-events-none absolute inset-y-0 bg-panel/60 transition-opacity duration-[120ms] ${
    column ? 'opacity-100' : 'opacity-0'
  }${composing ? ' backdrop-grayscale' : ''}`
  const left = clamp(start * pxPerSecond, 0, contentWidth)
  const right = clamp(end * pxPerSecond, 0, contentWidth)
  return (
    <>
      <div aria-hidden="true" className={veil} style={{ left: 0, width: left }} />
      <div aria-hidden="true" className={veil} style={{ left: right, width: contentWidth - right }} />
    </>
  )
}

import { useRef } from 'react'
import { formatClock, formatTimecode } from '../../studio/format'
import { useStudio } from '../../studio/store'
import {
  BASE_PAD_BOTTOM,
  FLAG_HEIGHT,
  FLAG_WIDTH,
  SCRUB_HEIGHT,
  SCRUB_LINE_Y,
  timeAtClientX,
  type TrackGeometry,
} from './geometry'

const LINE_WIDTH = 2

/*
  The playhead moves every frame during playback. These two components are the
  only parts of the timeline that subscribe to it, so that is all that re-renders.
*/

/**
 * The white time flag on the scrub line and the line dropping from it through
 * every lane to the foot of the film. Drag the flag, or use the arrow keys on it.
 */
export function Playhead({ duration, pxPerSecond, contentRef }: TrackGeometry) {
  const playhead = useStudio((s) => s.playhead)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  // Seconds between the pointer and the line when the flag was grabbed, so it does not jump on the first move.
  const grab = useRef<number | null>(null)

  return (
    <div
      className="pointer-events-none absolute top-0 z-40 w-0"
      style={{ left: playhead * pxPerSecond, bottom: BASE_PAD_BOTTOM }}
    >
      <div
        className="absolute bottom-0 rounded-full bg-paper"
        style={{ top: SCRUB_LINE_Y, left: -LINE_WIDTH / 2, width: LINE_WIDTH }}
      />
      {/* Sticky, so the flag stays on the scrub line when the lanes scroll under it. */}
      <div className="sticky top-0" style={{ height: SCRUB_HEIGHT }}>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Playhead"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={playhead}
          aria-valuetext={formatTimecode(playhead)}
          // Whole seconds at a fixed width: the flag is always centred on the line and never wider than
          // the gutters allow. Tenths are in the transport's readout. An outline would be cut off by the
          // scroll box at the top and at the ends of the clip, so keyboard focus turns the flag mint instead.
          className="tnum pointer-events-auto absolute flex cursor-ew-resize touch-none items-center justify-center rounded-full bg-paper text-xs font-semibold whitespace-nowrap text-on-paper focus-visible:bg-seed focus-visible:text-on-seed focus-visible:-outline-offset-2"
          style={{ top: SCRUB_LINE_Y - FLAG_HEIGHT / 2, left: -FLAG_WIDTH / 2, width: FLAG_WIDTH, height: FLAG_HEIGHT }}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            grab.current = timeAtClientX(event.clientX, contentRef.current, pxPerSecond) - playhead
          }}
          onPointerMove={(event) => {
            if (grab.current === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return
            setPlayhead(timeAtClientX(event.clientX, contentRef.current, pxPerSecond) - grab.current)
          }}
          onPointerUp={() => {
            grab.current = null
          }}
          onPointerCancel={() => {
            grab.current = null
          }}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 1 : 0.1
            let next: number
            if (event.key === 'ArrowLeft') next = playhead - step
            else if (event.key === 'ArrowRight') next = playhead + step
            else if (event.key === 'Home') next = 0
            else if (event.key === 'End') next = duration
            else return
            event.preventDefault()
            event.stopPropagation()
            setPlayhead(next)
          }}
        >
          {formatClock(playhead)}
        </div>
      </div>
    </div>
  )
}

/** "00:02 / 00:10" in the transport's time pill, with tenths ("00:02.3 / 00:10") once zoomed in. */
export function PlayheadReadout({ duration }: { duration: number }) {
  const playhead = useStudio((s) => s.playhead)
  // Tenths only matter once there is room on the timeline to see them.
  const zoomedIn = useStudio((s) => s.zoom > 1)
  return (
    // One line of text, centred by its line height, so the words stay "00:02 / 00:10" for anything reading them.
    <span className="tnum h-9 rounded-full bg-well px-3 text-sm leading-9 font-medium whitespace-nowrap text-white/50">
      <span className="text-ink">{zoomedIn ? formatTimecode(playhead) : formatClock(playhead)}</span> /{' '}
      {formatClock(duration)}
    </span>
  )
}

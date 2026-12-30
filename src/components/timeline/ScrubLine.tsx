import { memo, type PointerEvent } from 'react'
import { useStudio } from '../../studio/store'
import { SCRUB_HEIGHT, SCRUB_LINE_HEIGHT, SCRUB_LINE_Y, timeAtClientX, type TrackGeometry } from './geometry'

/**
 * The line along the top that the time flag rides on, as wide as the lanes.
 * Press or drag anywhere on its row to move the playhead.
 */
export const ScrubLine = memo(function ScrubLine({ pxPerSecond, contentRef }: TrackGeometry) {
  const setPlayhead = useStudio((s) => s.setPlayhead)

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    setPlayhead(timeAtClientX(event.clientX, contentRef.current, pxPerSecond))
  }

  return (
    <div
      // The time flag is the keyboard way to move through time; this is its pointer shortcut.
      aria-hidden="true"
      // Opaque, because lanes scroll underneath it when there are many.
      className="sticky top-0 z-30 cursor-pointer touch-none bg-panel"
      style={{ height: SCRUB_HEIGHT }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        scrub(event)
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event)
      }}
    >
      <div
        className="absolute inset-x-0 rounded-full bg-line-soft"
        style={{ top: SCRUB_LINE_Y - SCRUB_LINE_HEIGHT / 2, height: SCRUB_LINE_HEIGHT }}
      />
    </div>
  )
})

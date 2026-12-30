import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStudio } from '../../studio/store'
import { FilmAddSlot } from './AddSlot'
import { BaseTrack } from './BaseTrack'
import { CoachMark } from './CoachMark'
import { DraftStrip } from './DraftStrip'
import {
  BASE_PAD_BOTTOM,
  FILM_HEIGHT,
  GUTTER,
  LANES_PAD_TOP,
  LANE_GAP,
  LANE_HEIGHT,
  LANE_PITCH,
  MAX_TRACKS_HEIGHT,
  MAX_VISIBLE_LANES,
  MIN_LANES,
  SCRUB_HEIGHT,
  SCRUB_LINE_HEIGHT,
  SCRUB_LINE_Y,
  TRANSPORT_HEIGHT,
  TRANSPORT_PAD_BOTTOM,
  TRANSPORT_PAD_TOP,
  followScroll,
  laneCount,
  laneTop,
  revealScrollTop,
  scrollAfterZoom,
  zoomAfterWheel,
} from './geometry'
import { useTimelineHover } from './hover'
import { Lanes } from './Lanes'
import { Playhead } from './Playhead'
import { ScrubLine } from './ScrubLine'
import { selectDraftTrack } from './selectors'
import { Transport } from './Transport'

/*
  One scroll box holds the scrub line, the lanes and the film. It scrolls
  sideways when zoomed in and, past a few lanes, up and down; the scrub line
  sticks to its top and the film to its bottom. The sideways scrollbar is always
  given its space so the timeline does not change height when zoom passes 1.
*/
const SCROLL_BOX = 'scroll-thin overflow-x-scroll overflow-y-auto overscroll-x-contain'

/** The bottom of the stage: scrub line, lanes of edit strips, film strip and transport. */
export function Timeline() {
  const hasClip = useStudio((s) => s.clip !== null)
  const opening = useStudio((s) => s.opening !== null)
  const ref = useRef<HTMLElement>(null)

  // Ctrl or Cmd with the wheel zooms. React's own wheel listener is passive
  // and could not stop the browser zooming the whole page, so this one is attached by hand.
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      const { clip, zoom, setZoom } = useStudio.getState()
      if (!clip) return
      event.preventDefault()
      setZoom(zoomAfterWheel(zoom, event.deltaY, event.deltaMode))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  return (
    // No surface of its own: it sits on the stage it shares with the picture.
    <section ref={ref} aria-label="Timeline" className="min-w-0 select-none">
      {opening ? (
        <OpeningPlaceholder />
      ) : (
        <>
          {hasClip ? <Tracks /> : <EmptyTracks />}
          <Transport />
        </>
      )}
    </section>
  )
}

function Tracks() {
  const duration = useStudio((s) => s.clip?.duration ?? 0)
  const zoom = useStudio((s) => s.zoom)
  const lanes = useStudio((s) => laneCount(s.layers, selectDraftTrack(s)))
  const clipId = useStudio((s) => s.clip?.id ?? null)
  const selectedLayerId = useStudio((s) => s.selectedLayerId)
  // The lane the user is working in: the draft's while seconds are picked, else the selected strip's.
  const focusTrack = useStudio(
    (s) => selectDraftTrack(s) ?? s.layers.find((l) => l.id === s.selectedLayerId)?.track ?? null,
  )

  const boxRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  /** Inner width of the scroll box, gutters included. Zero until measured. */
  const [boxWidth, setBoxWidth] = useState(0)

  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    setBoxWidth(box.clientWidth)
    // Rounded down: a fraction of a pixel too wide would make the fitted clip scrollable.
    const observer = new ResizeObserver(([entry]) => setBoxWidth(Math.floor(entry.contentRect.width)))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  // A hover belongs to the video it was made on; a new video starts with none.
  useEffect(() => {
    useTimelineHover.getState().clear()
    useTimelineHover.getState().setTrim(null)
  }, [clipId])

  const visibleWidth = Math.max(0, boxWidth - GUTTER * 2)
  const contentWidth = visibleWidth * zoom
  const pxPerSecond = duration > 0 ? contentWidth / duration : 0

  // The scroll position as it was before the latest render. After a zoom out
  // the browser may already have clamped the live value, so it cannot be read back.
  const scrollLeft = useRef(0)
  const previousScale = useRef(0)

  // When the scale changes, keep the playhead where it was on screen.
  useLayoutEffect(() => {
    const box = boxRef.current
    const previous = previousScale.current
    previousScale.current = pxPerSecond
    if (!box || previous <= 0 || pxPerSecond <= 0 || previous === pxPerSecond) return
    box.scrollLeft = scrollAfterZoom({
      playhead: useStudio.getState().playhead,
      prevPxPerSecond: previous,
      nextPxPerSecond: pxPerSecond,
      prevScrollLeft: scrollLeft.current,
      viewWidth: visibleWidth,
    })
    scrollLeft.current = box.scrollLeft
  }, [pxPerSecond, visibleWidth])

  // While playing, turn the page when the playhead nears the right edge.
  // Subscribed outside React so playback does not re-render the tracks.
  useEffect(() => {
    if (pxPerSecond <= 0) return
    return useStudio.subscribe((state, previous) => {
      if (!state.playing || state.playhead === previous.playhead) return
      const box = boxRef.current
      if (!box) return
      const next = followScroll({
        playheadX: GUTTER + state.playhead * pxPerSecond,
        scrollLeft: scrollLeft.current,
        viewWidth: boxWidth,
        maxScrollLeft: contentWidth + GUTTER * 2 - boxWidth,
      })
      if (next === null) return
      box.scrollLeft = next
      scrollLeft.current = box.scrollLeft
    })
  }, [pxPerSecond, boxWidth, contentWidth])

  // With more lanes than fit, bring the one being worked in into view (a new edit can land on a hidden lane).
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box || focusTrack === null || lanes <= MAX_VISIBLE_LANES) return
    const next = revealScrollTop({
      laneTop: laneTop(focusTrack, lanes),
      scrollTop: box.scrollTop,
      viewHeight: box.clientHeight,
    })
    if (next !== null) box.scrollTop = next
  }, [selectedLayerId, focusTrack, lanes])

  const geometry = { duration, pxPerSecond, contentWidth, contentRef }

  return (
    // The tip stands up out of the scroll box, which would cut it off, so it is placed against this wrapper instead.
    <div className="relative">
      <div
        ref={boxRef}
        className={SCROLL_BOX}
        style={{ maxHeight: MAX_TRACKS_HEIGHT }}
        onScroll={(event) => {
          scrollLeft.current = event.currentTarget.scrollLeft
        }}
      >
        <div className="box-content" style={{ width: contentWidth, paddingInline: GUTTER }}>
          <div ref={contentRef} className="relative">
            <ScrubLine {...geometry} />
            <Lanes lanes={lanes} pxPerSecond={pxPerSecond} duration={duration} contentWidth={contentWidth} />
            <BaseTrack {...geometry} />
            {/* Before the draft strip, which then sits on top and wins the pointer where the two overlap. */}
            <FilmAddSlot lanes={lanes} {...geometry} />
            <DraftStrip lanes={lanes} {...geometry} />
            <Playhead {...geometry} />
          </div>
        </div>
      </div>
      <CoachMark boxRef={boxRef} boxWidth={boxWidth} lanes={lanes} pxPerSecond={pxPerSecond} />
    </div>
  )
}

/** No video yet: the same shape with nothing in it, so the stage does not jump when one is opened. */
function EmptyTracks() {
  return (
    <div className={SCROLL_BOX}>
      <div style={{ paddingInline: GUTTER }}>
        <div className="relative" style={{ height: SCRUB_HEIGHT }}>
          <div
            className="absolute inset-x-0 rounded-full bg-line-soft"
            style={{ top: SCRUB_LINE_Y - SCRUB_LINE_HEIGHT / 2, height: SCRUB_LINE_HEIGHT }}
          />
        </div>
        <div style={{ paddingTop: LANES_PAD_TOP }}>
          {Array.from({ length: MIN_LANES }, (_, index) => (
            <div
              key={index}
              className="rounded-strip bg-well"
              style={{ height: LANE_HEIGHT, marginBottom: LANE_GAP }}
            />
          ))}
        </div>
        <p
          className="m-0 flex items-center justify-center rounded-strip bg-well text-xs text-ink-3"
          style={{ height: FILM_HEIGHT, marginBottom: BASE_PAD_BOTTOM }}
        >
          Open a video to start cutting.
        </p>
      </div>
    </div>
  )
}

/**
 * Shown while a chosen video is being read in: soft shapes where the film and
 * the transport will be. It is as tall as the timeline of a freshly opened
 * video, so nothing moves when the real one takes its place.
 */
function OpeningPlaceholder() {
  return (
    <div aria-hidden="true">
      <div className={SCROLL_BOX}>
        <div style={{ paddingInline: GUTTER, paddingTop: SCRUB_HEIGHT + LANES_PAD_TOP + MIN_LANES * LANE_PITCH }}>
          <div
            className="animate-pulse rounded-strip bg-raised motion-reduce:animate-none"
            style={{ height: FILM_HEIGHT, marginBottom: BASE_PAD_BOTTOM }}
          />
        </div>
      </div>
      <div
        className="flex items-center gap-2 px-4"
        style={{ height: TRANSPORT_HEIGHT, paddingTop: TRANSPORT_PAD_TOP, paddingBottom: TRANSPORT_PAD_BOTTOM }}
      >
        <div className="size-9 rounded-full bg-well" />
        <div className="size-9 rounded-full bg-well" />
        <div className="h-9 w-28 rounded-full bg-well" />
        <div className="ml-auto h-9 w-39 rounded-full bg-well" />
        <div className="size-9 rounded-full bg-well" />
      </div>
    </div>
  )
}

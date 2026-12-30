import { X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { useStudio } from '../../studio/store'
import { IconButton } from '../../ui/Button'
import { COACH_WIDTH, coachPlacement, coachShows, useCoach } from './coach'
import { DRAFT_MIN_WIDTH } from './draft'
import { GUTTER, laneTop } from './geometry'
import { selectDraftTrack } from './selectors'
import { STAGE_ID } from '../../lib/dom'

/** The tip's height until it has been measured: its padding, the drawing, the title and two lines. */
const HEIGHT_GUESS = 222

// The drawing's one movement: an end of the little strip is pulled out and let back, slowly.
const PULL = '@keyframes coach-pull { from { width: 38% } to { width: 66% } }'

/** The row of frames in the drawing, light and dark by turns so they read as separate pictures. */
const FRAMES = ['bg-hover', 'bg-raised', 'bg-hover', 'bg-raised', 'bg-hover', 'bg-raised']

interface CoachMarkProps {
  /** The scroll box the draft strip lives in. The tip sits outside it, or it would be cut off at the box's top. */
  boxRef: RefObject<HTMLDivElement | null>
  /** Inner width of that box. */
  boxWidth: number
  lanes: number
  pxPerSecond: number
}

/**
 * A tip above the draft strip, the first time an edit is composed: what the
 * strip is and that it can be dragged and resized. Goes for good on its close
 * button, on Escape, or once the draft has been dragged.
 */
export function CoachMark(props: CoachMarkProps) {
  const seen = useCoach((s) => s.seen)
  const composing = useStudio((s) => s.activeTool !== null)
  const hasDraft = useStudio((s) => s.range !== null)
  if (!coachShows({ seen, composing, hasDraft })) return null
  return <CoachCard {...props} />
}

function CoachCard({ boxRef, boxWidth, lanes, pxPerSecond }: CoachMarkProps) {
  const titleId = useId()
  const range = useStudio((s) => s.range)
  const track = useStudio(selectDraftTrack)
  const dismiss = useCoach((s) => s.dismiss)
  const wholeSeconds = useStudio((s) => s.wholeSeconds)
  const card = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ left: 0, top: 0 })
  const [height, setHeight] = useState(HEIGHT_GUESS)
  /** From the stage's top edge down to the top of the tracks. Unknown until measured, and then no limit. */
  const [roomAbove, setRoomAbove] = useState(Number.POSITIVE_INFINITY)

  // The draft moves under the tip when the tracks scroll; follow it.
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    const read = () =>
      setScroll((was) =>
        was.left === box.scrollLeft && was.top === box.scrollTop ? was : { left: box.scrollLeft, top: box.scrollTop },
      )
    read()
    box.addEventListener('scroll', read, { passive: true })
    return () => box.removeEventListener('scroll', read)
  }, [boxRef])

  useLayoutEffect(() => {
    const measure = () => {
      const element = card.current
      if (!element) return
      setHeight(element.offsetHeight)
      const stage = document.getElementById(STAGE_ID)
      const tracks = element.offsetParent
      if (stage && tracks) setRoomAbove(tracks.getBoundingClientRect().top - stage.getBoundingClientRect().top)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // Escape puts the tip away and does nothing else: caught before the room's own shortcut, which would close the tool.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An open dialog owns the keyboard, Escape included.
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [dismiss])

  if (!range || track === null) return null

  const place = coachPlacement({
    draftLeft: GUTTER + range.start * pxPerSecond - scroll.left,
    draftWidth: Math.max(DRAFT_MIN_WIDTH, (range.end - range.start) * pxPerSecond),
    draftTop: laneTop(track, lanes) - scroll.top,
    cardHeight: height,
    boxWidth,
    roomAbove,
  })

  const close = (event: MouseEvent<HTMLButtonElement>) => {
    // The button is about to go. If the keyboard was on it, hand the focus to the draft rather than drop it.
    const hadFocus = document.activeElement === event.currentTarget
    dismiss()
    if (hadFocus) boxRef.current?.querySelector<HTMLElement>('[aria-label="Selection start"]')?.focus()
  }

  return (
    <div
      ref={card}
      // A note, not a dialog: it never takes the focus, and everything under it keeps working.
      role="note"
      aria-labelledby={titleId}
      // Over everything else on the stage, the picture included.
      className="absolute z-[60] rounded-card border border-white/10 bg-well p-3 shadow-lg shadow-black/40"
      style={{ left: place.left, top: place.top, width: COACH_WIDTH }}
    >
      <style>{PULL}</style>
      <div aria-hidden="true" className="relative h-[120px] overflow-hidden rounded-[10px] bg-panel">
        <div className="absolute inset-x-4 top-7 h-7 rounded-md bg-well">
          <div className="absolute inset-y-0 left-[16%] w-[38%] animate-[coach-pull_2.8s_ease-in-out_infinite_alternate] rounded-md border-2 border-seed bg-panel motion-reduce:animate-none">
            <span className="absolute inset-y-0 left-0 w-1 bg-seed" />
            <span className="absolute inset-y-0 right-0 w-1 bg-seed" />
            {/* The pointer doing the pulling. */}
            <span className="absolute top-1/2 -right-2.5 size-4 -translate-y-1/2 rounded-full border-2 border-paper bg-paper/25" />
          </div>
        </div>
        <div className="absolute inset-x-4 top-[60px] flex h-8 gap-px overflow-hidden rounded-md">
          {FRAMES.map((tone, index) => (
            <span key={index} className={`flex-1 ${tone}`} />
          ))}
        </div>
      </div>
      <p id={titleId} className="m-0 mt-3 text-[16px] leading-5 font-semibold text-paper">
        {wholeSeconds ? 'Pick whole seconds to change' : 'Pick the seconds to change'}
      </p>
      <p className="m-0 mt-1 text-sm leading-5 text-white/50">
        Only this part changes. Drag it to move, pull an end to resize.
      </p>
      <IconButton
        label="Close tip"
        shape="round"
        className="absolute top-2 right-2 size-6! bg-white/10! text-paper! hover:bg-white/20!"
        onClick={close}
      >
        <X size={14} aria-hidden="true" />
      </IconButton>
    </div>
  )
}

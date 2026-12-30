import { Plus } from 'lucide-react'
import { useId } from 'react'
import { formatClock } from '../../studio/format'
import { useLive } from '../../live'
import { useStudio } from '../../studio/store'
import type { TimeRange } from '../../studio/types'
import { planAddSlot } from './focus'
import { LANE_HEIGHT, TOOLTIP_ROOM, laneTop, tooltipBox, type TrackGeometry } from './geometry'
import { useTimelineHover } from './hover'

const ADD_HINT = 'Click to add an effect to this part of the clip'
// Short enough for the room the tooltip is given (TOOLTIP_ROOM).
const BUSY_HINT = 'An edit is already in progress'

const TIP_HEIGHT = 28
const TIP_GAP = 6
/** A slot over one second of a long clip would be a sliver; keep it clickable. */
const MIN_SLOT_WIDTH = 24

interface AddSlotProps {
  /** The seconds a new edit would cover, already snapped. */
  range: TimeRange
  /** The lane the slot is drawn in, which is where the new edit will go. */
  track: number
  /** Where the slot sits inside its offset parent. */
  left: number
  top: number
  width: number
  /** Left edge of the tooltip's box, in the same coordinates; see `tooltipBox`. */
  tipLeft: number
  tipWidth: number
}

/**
 * The ghost slot that appears in a free lane above whatever is hovered. A
 * press on it selects those seconds for a new edit and hands over to the tools.
 */
export function AddSlot({ range, track, left, top, width, tipLeft, tipWidth }: AddSlotProps) {
  const tipId = useId()
  const setRange = useStudio((s) => s.setRange)
  const selectLayer = useStudio((s) => s.selectLayer)
  const closeTool = useStudio((s) => s.closeTool)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const hold = useTimelineHover((s) => s.hold)
  const leave = useTimelineHover((s) => s.leave)
  const clear = useTimelineHover((s) => s.clear)
  // One real edit at a time. The slot still picks the seconds; the tool panel is where a second edit is held back.
  const busy = useLive((s) => s.jobOpen)

  return (
    <>
      <button
        type="button"
        // The tooltip below says what the plus does, so this takes no second, native tooltip.
        aria-label={`Add an effect to ${formatClock(range.start)} to ${formatClock(range.end)}`}
        aria-describedby={tipId}
        // Same level as the draft strip, which comes later in the page and so wins where they overlap.
        className="absolute z-[1] flex items-center justify-center rounded-strip border border-line bg-raised/60 text-ink-2 transition-colors hover:bg-raised hover:text-ink"
        style={{ left, top, width: Math.max(MIN_SLOT_WIDTH, width), height: LANE_HEIGHT }}
        // Part of the same hover as the strip or film below it: arriving here cancels the close.
        onPointerEnter={hold}
        onPointerLeave={leave}
        onClick={() => {
          // Keep the selection in this lane: it must not drop into a free lane under the hovered edit.
          setRange(range, track)
          selectLayer(null)
          closeTool()
          setPlayhead(range.start)
          // The slot has done its job; the draft strip takes its place.
          clear()
        }}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
      <div
        className="pointer-events-none absolute z-50 flex justify-center"
        style={{ left: tipLeft, width: tipWidth, top: top - TIP_GAP - TIP_HEIGHT, height: TIP_HEIGHT }}
      >
        <span
          id={tipId}
          role="tooltip"
          // Sticky sideways, so it stays in view when the slot runs wider than the window.
          className="sticky right-2 left-2 flex h-full items-center rounded-[8px] border border-line bg-raised px-2.5 text-xs whitespace-nowrap text-ink-2"
        >
          {busy ? BUSY_HINT : ADD_HINT}
        </span>
      </div>
    </>
  )
}

/**
 * The add slot for the piece of film under the pointer. Strips draw their own
 * slot beside themselves, where the Tab key finds it; the film has no keyboard
 * focus of its own, so its slot lives here, over the lanes.
 */
export function FilmAddSlot({ lanes, duration, pxPerSecond, contentWidth }: TrackGeometry & { lanes: number }) {
  const target = useTimelineHover((s) => s.target)
  const layers = useStudio((s) => s.layers)
  const wholeSeconds = useStudio((s) => s.wholeSeconds)
  if (target?.kind !== 'segment') return null
  const plan = planAddSlot(layers, target, -1, duration, wholeSeconds)
  if (!plan) return null

  const left = plan.range.start * pxPerSecond
  const width = (plan.range.end - plan.range.start) * pxPerSecond
  const tip = tooltipBox(left, width, contentWidth, TOOLTIP_ROOM)
  return (
    <AddSlot
      range={plan.range}
      track={plan.track}
      left={left}
      top={laneTop(plan.track, lanes)}
      width={width}
      tipLeft={tip.left}
      tipWidth={tip.width}
    />
  )
}

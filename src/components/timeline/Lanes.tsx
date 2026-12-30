import { AlertCircle, Eye, EyeOff } from 'lucide-react'
import { memo, useMemo, useRef } from 'react'
import { getTool } from '../../studio/catalog'
import { formatClock, formatTimecode } from '../../studio/format'
import { KIND_LOOK } from '../../studio/kinds'
import { useStudio } from '../../studio/store'
import { clamp } from '../../studio/timeline'
import type { EditLayer, TimeRange } from '../../studio/types'
import { IconButton } from '../../ui/Button'
import { AddSlot } from './AddSlot'
import { planAddSlot, stripLighting, type AddSlotPlan } from './focus'
import {
  LANE_GAP,
  LANES_PAD_TOP,
  LANE_HEIGHT,
  LANE_PITCH,
  TOOLTIP_ROOM,
  stripDensity,
  tileLayout,
  tileThumbnails,
  tooltipBox,
} from './geometry'
import { useTimelineHover } from './hover'
import { liveDescription, liveStatusText, stripState } from './liveStrip'
import { resultAspect, useResultFrames } from './resultFrames'
import { selectAspect, selectThumbnails } from './selectors'
import { useFocusColumn } from './useFocusColumn'
import { clampTrim, trimLimits, type TrimSide } from './trim'

/** The hairline around a strip. */
const STRIP_BORDER = 1
/** The label tab across the top of a strip. */
const TAB_HEIGHT = 17
const FRAMES_HEIGHT = LANE_HEIGHT - STRIP_BORDER * 2 - TAB_HEIGHT
/** A one-second edit on a ten-minute clip would otherwise be a hair; keep it findable. */
const MIN_STRIP_WIDTH = 4
/** Space between strips that meet on a lane, so they read as two. */
const STRIP_GAP = 2
/** Widest a trim handle's drag target gets inside each end of the selected strip. */
const HANDLE_WIDTH = 12
/** Below this the grips would crowd each other; the ends still drag. */
const GRIPS_FROM_WIDTH = 28
/** Below this there is no room for the eye button beside the grips. */
const EYE_FROM_WIDTH = 64
const EYE_SIZE = 20

interface LanesProps {
  lanes: number
  pxPerSecond: number
  duration: number
  contentWidth: number
}

/** The lanes of edits above the film strip, highest first so lane 0 sits on the film. */
export const Lanes = memo(function Lanes({ lanes, pxPerSecond, duration, contentWidth }: LanesProps) {
  const layers = useStudio((s) => s.layers)
  const selectedLayerId = useStudio((s) => s.selectedLayerId)
  const selectLayer = useStudio((s) => s.selectLayer)
  const thumbnails = useStudio(selectThumbnails)
  const aspect = useStudio(selectAspect)
  const cuts = useStudio((s) => s.cuts)
  const wholeSeconds = useStudio((s) => s.wholeSeconds)
  const column = useFocusColumn()
  const hoveredId = useTimelineHover((s) => (s.target?.kind === 'layer' ? s.target.id : null))
  const trimming = useTimelineHover((s) => s.trim !== null)

  return (
    <div role="group" aria-label="Edits" style={{ paddingTop: LANES_PAD_TOP }}>
      {Array.from({ length: lanes }, (_, index) => {
        const track = lanes - 1 - index
        return (
          <div
            key={track}
            className="relative rounded-strip bg-well"
            style={{ height: LANE_HEIGHT, marginBottom: LANE_GAP }}
            onClick={(event) => {
              // A press on the bare lane lets go of the selected strip. The draft selection is not its business.
              if (event.target === event.currentTarget) selectLayer(null)
            }}
          >
            {cuts.map((time) => (
              // Cuts run up through the lanes, so the pieces of the film read across the whole timeline.
              // Drawn before the strips, which cover them.
              <div
                key={time}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-px bg-line"
                style={{ left: Math.round(time * pxPerSecond) }}
              />
            ))}
            {layers.map((layer) => {
              if (layer.track !== track) return null
              const hovered = layer.id === hoveredId
              return (
                <Strip
                  key={layer.id}
                  layer={layer}
                  selected={layer.id === selectedLayerId}
                  hovered={hovered}
                  columnStart={column ? column.start : null}
                  columnEnd={column ? column.end : null}
                  isColumnSource={column?.layerId === layer.id}
                  composing={column?.composing ?? false}
                  // No slot while an end is being dragged: the strip is changing under it.
                  slot={hovered && !trimming ? planAddSlot(layers, layer, layer.track, duration, wholeSeconds) : null}
                  pxPerSecond={pxPerSecond}
                  duration={duration}
                  contentWidth={contentWidth}
                  thumbnails={thumbnails}
                  aspect={aspect}
                />
              )
            })}
          </div>
        )
      })}
    </div>
  )
})

interface StripProps {
  layer: EditLayer
  selected: boolean
  /** The pointer or the keyboard focus is on this strip. */
  hovered: boolean
  /** The focus column, as plain numbers so strips it does not touch can skip rendering. */
  columnStart: number | null
  columnEnd: number | null
  isColumnSource: boolean
  /** The column is the draft's while a tool is open: strips outside it go grey as well as faint. */
  composing: boolean
  slot: AddSlotPlan | null
  pxPerSecond: number
  duration: number
  contentWidth: number
  thumbnails: string[]
  aspect: number
}

/*
  One edit on its lane. The wrapper is the hover region and holds, side by
  side, the button that selects the strip, the trim handles and eye button of
  a selected strip, and the add slot of a hovered one. Memoised: a rendering
  edit replaces only its own layer object several times a second, and the
  other strips should sit still.
*/
const Strip = memo(function Strip({
  layer,
  selected,
  hovered,
  columnStart,
  columnEnd,
  isColumnSource,
  composing,
  slot,
  pxPerSecond,
  duration,
  contentWidth,
  thumbnails,
  aspect,
}: StripProps) {
  const selectLayer = useStudio((s) => s.selectLayer)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const toggleLayer = useStudio((s) => s.toggleLayer)
  // While an end is dragged the strip shows the new extent; the store hears once, on release.
  const preview = useTimelineHover((s) => (s.trim && s.trim.id === layer.id ? s.trim : null))
  const start = preview ? preview.start : layer.start
  const end = preview ? preview.end : layer.end

  const label = getTool(layer.kind).label
  const left = start * pxPerSecond + STRIP_GAP / 2
  const width = Math.max(MIN_STRIP_WIDTH, (end - start) * pxPerSecond - STRIP_GAP)

  const column = columnStart !== null && columnEnd !== null ? { start: columnStart, end: columnEnd } : null
  // A hidden edit is left out of the result, so it is never lit up as part of the column.
  const lighting = layer.enabled ? stripLighting({ start, end }, column, isColumnSource) : { kind: 'dim' as const }
  const dimmed = column !== null && !isColumnSource && lighting.kind !== 'plain'
  const faceLook = dimmed ? (composing ? 'opacity-45 grayscale' : 'opacity-35') : layer.enabled ? '' : 'opacity-40'

  const name = `${label}, ${formatClock(layer.start)} to ${formatClock(layer.end)}`
  // A real edit says where its job stands; a sample keeps its pretend percentage.
  const state =
    stripState(layer) !== 'sample'
      ? liveDescription(layer)
      : layer.status === 'failed'
        ? 'Failed'
        : layer.status === 'rendering'
          ? `Rendering, ${Math.round(layer.progress * 100)} percent`
          : layer.enabled
            ? undefined
            : 'Hidden, left out of the result'
  // Read here, once, and handed to the face, which is drawn twice when only part of the strip is lit.
  const result = useResultFrames(layer)

  const face = (
    <StripFace
      layer={layer}
      start={start}
      end={end}
      width={width}
      selected={selected}
      duration={duration}
      thumbnails={thumbnails}
      result={result}
      aspect={aspect}
    />
  )

  // The lit part, in the strip's own pixels (the strip starts half a gap in from its first second).
  const litLeft =
    lighting.kind === 'part' ? clamp((lighting.start - start) * pxPerSecond - STRIP_GAP / 2, 0, width) : 0
  const litRight =
    lighting.kind === 'part' ? clamp((lighting.end - start) * pxPerSecond - STRIP_GAP / 2, 0, width) : 0
  const litWidth = litRight - litLeft

  const slotLeft = slot ? slot.range.start * pxPerSecond : 0
  const slotWidth = slot ? (slot.range.end - slot.range.start) * pxPerSecond : 0
  const tip = tooltipBox(slotLeft, slotWidth, contentWidth, TOOLTIP_ROOM)

  return (
    <div
      className="absolute inset-y-0"
      style={{ left, width }}
      onPointerEnter={() => useTimelineHover.getState().enter({ kind: 'layer', id: layer.id })}
      onPointerLeave={() => useTimelineHover.getState().leave()}
      onFocus={() => useTimelineHover.getState().enter({ kind: 'layer', id: layer.id })}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) useTimelineHover.getState().leave()
      }}
    >
      {preview && (
        // All the seconds the edit was rendered for: the furthest the ends can be pulled back out to.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 rounded-[10px] border border-dashed border-ink-3"
          style={{
            left: (layer.fullStart - start) * pxPerSecond,
            width: Math.max(0, (layer.fullEnd - layer.fullStart) * pxPerSecond - STRIP_GAP),
          }}
        />
      )}

      <button
        type="button"
        aria-label={name}
        aria-description={state}
        aria-pressed={selected}
        title={state ? `${name}. ${state}` : name}
        onClick={() => selectLayer(layer.id)}
        onDoubleClick={() => setPlayhead(layer.start)}
        className="absolute inset-0 rounded-[10px] text-left"
      >
        {/* Dimming is on a layer inside the button, so it never touches the outlines or the focus ring. */}
        <span className={`block size-full transition-[opacity,filter] duration-[120ms] ${faceLook}`}>{face}</span>
        {lighting.kind === 'part' && (
          // The seconds inside the focus column, at full brightness: a second copy of the
          // face, cut to those seconds and laid exactly over the dimmed one.
          <span className="absolute inset-y-0 overflow-hidden rounded-[10px]" style={{ left: litLeft, width: litWidth }}>
            <span className="absolute inset-y-0" style={{ left: -litLeft, width }}>
              {face}
            </span>
            {/* Under a draft the lit part is one piece of a column running down the whole stack, so it takes no outline of its own. */}
            {!composing && <span className="absolute inset-0 rounded-[10px] border border-dashed border-paper" />}
          </span>
        )}
      </button>

      {/* Outlines are drawn here, not as the button's outline, which is left for keyboard focus. */}
      {selected ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[10px] border-2 border-seed" />
      ) : (
        hovered && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[10px] border border-dashed border-paper"
          />
        )
      )}

      {selected && (
        <>
          <TrimHandle side="start" layer={layer} start={start} end={end} width={width} pxPerSecond={pxPerSecond} />
          <TrimHandle side="end" layer={layer} start={start} end={end} width={width} pxPerSecond={pxPerSecond} />
          {width >= EYE_FROM_WIDTH && (
            <IconButton
              label={layer.enabled ? 'Hide edit' : 'Show edit'}
              shape="round"
              className="absolute size-5! bg-black/60! text-paper!"
              style={{ right: HANDLE_WIDTH + 2, top: STRIP_BORDER + TAB_HEIGHT + (FRAMES_HEIGHT - EYE_SIZE) / 2 }}
              onClick={() => toggleLayer(layer.id)}
            >
              {layer.enabled ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />}
            </IconButton>
          )}
        </>
      )}

      {slot && (
        // Inside the wrapper, so it is the next stop for the Tab key and part of the same hover.
        // Its place is worked out along the whole clip, then moved into the wrapper's own coordinates.
        <AddSlot
          range={slot.range}
          track={slot.track}
          left={slotLeft - left}
          top={-(slot.track - layer.track) * LANE_PITCH}
          width={slotWidth}
          tipLeft={tip.left - left}
          tipWidth={tip.width}
        />
      )}
    </div>
  )
})

interface StripFaceProps {
  layer: EditLayer
  /** The seconds shown, which differ from the layer's while an end is dragged. */
  start: number
  end: number
  width: number
  selected: boolean
  duration: number
  thumbnails: string[]
  /** Frames of a real edit's finished video; empty for a sample, and until they have been read. */
  result: readonly string[]
  aspect: number
}

/**
 * What a strip looks like: a label tab over the frames it covers. A sample
 * edit shows the footage through its tool's look, with a percentage while it
 * pretends to render. A real edit names the phase its job is in, with light
 * moving along it while the job moves and a mark in place of the tool's icon
 * when the job waits for an answer; once delivered, its frames are the finished video's.
 */
function StripFace({ layer, start, end, width, selected, duration, thumbnails, result, aspect }: StripFaceProps) {
  const look = KIND_LOOK[layer.kind]
  const label = getTool(layer.kind).label
  const state = stripState(layer)
  const sample = state === 'sample'
  const failed = sample ? layer.status === 'failed' : state === 'failed'
  // Under way: the light moves. A job that has stopped for an answer is unfinished too, but nothing is moving.
  const working = sample ? layer.status === 'rendering' : state === 'working'
  const waiting = state === 'waiting'
  const Icon = waiting ? AlertCircle : look.icon
  const density = stripDensity(width)
  const tabText = sample
    ? failed
      ? 'Failed'
      : working
        ? `${label} ${Math.round(layer.progress * 100)}%`
        : label
    : state === 'delivered'
      ? label
      : liveStatusText(layer)
  const showResult = result.length > 0
  // Failure outranks selection on the tab; the accent outline still says which strip is selected.
  const tab = failed ? 'bg-danger text-paper' : selected ? 'bg-seed text-on-seed' : 'bg-paper text-[#1a1a1a]'

  return (
    <span className="flex size-full flex-col overflow-hidden rounded-[10px] border border-white/20">
      <span
        // The side padding goes when only the icon fits, or it would push the icon out of a narrow strip.
        className={`flex shrink-0 items-center justify-center gap-[3px] ${density === 'full' ? 'px-3' : 'px-0.5'} ${tab}`}
        style={{ height: TAB_HEIGHT }}
      >
        {density !== 'bare' && <Icon size={10} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />}
        {density === 'full' && (
          <span className="tnum truncate text-[10px] leading-[14px] font-semibold tracking-[0.2px]">{tabText}</span>
        )}
      </span>
      <span className="relative min-h-0 flex-1 bg-raised">
        {showResult ? (
          // The finished video starts at the first second the edit was made for, so its frames are found from there.
          <Frames
            start={start - layer.fullStart}
            end={end - layer.fullStart}
            width={width}
            duration={layer.fullEnd - layer.fullStart}
            thumbnails={result}
            // Tiles in the finished video's own shape, which need not be the footage's.
            aspect={resultAspect(layer, aspect)}
            filter={undefined}
            dimmed={false}
          />
        ) : (
          <Frames
            start={start}
            end={end}
            width={width}
            duration={duration}
            thumbnails={thumbnails}
            aspect={aspect}
            // A failed edit changed nothing, so its frames are shown as they were.
            filter={failed ? undefined : look.placeholderFilter}
            dimmed={working || waiting || failed}
          />
        )}
        {/* Light travelling along the strip, with no start and no end: a real job has no true percentage.
            The stylesheet holds it still for people who ask for less motion, which leaves the plain stripes. */}
        {working && <span aria-hidden="true" className="strip-rendering absolute inset-0" />}
      </span>
    </span>
  )
}

interface FramesProps extends TimeRange {
  width: number
  /** Length of the video the thumbnails were taken from; `start` and `end` are seconds of that video. */
  duration: number
  thumbnails: readonly string[]
  aspect: number
  filter: string | undefined
  dimmed: boolean
}

/** The frames of the footage a strip covers. Its own component so a progress tick does not rebuild them. */
const Frames = memo(function Frames({ start, end, width, duration, thumbnails, aspect, filter, dimmed }: FramesProps) {
  const tiles = useMemo(() => {
    const layout = tileLayout(width, clamp(FRAMES_HEIGHT * aspect, 24, 90))
    return tileThumbnails(start, end, layout.count, duration, thumbnails.length).map((thumbnail, tile) => {
      // Whole pixels, so neighbouring frames meet without hairlines between them.
      const tileLeft = Math.round(tile * layout.width)
      return { thumbnail, left: tileLeft, width: Math.round((tile + 1) * layout.width) - tileLeft }
    })
  }, [start, end, width, duration, thumbnails.length, aspect])

  if (tiles.length === 0) return null
  return (
    <span className={`absolute inset-0 transition-opacity ${dimmed ? 'opacity-45' : ''}`} style={{ filter }}>
      {tiles.map((tile, index) => (
        <img
          key={index}
          src={thumbnails[tile.thumbnail]}
          alt=""
          draggable={false}
          // max-w-none: the reset caps images at their box's width, which would squash the frames.
          className="pointer-events-none absolute inset-y-0 h-full max-w-none object-cover"
          style={{ left: tile.left, width: tile.width }}
        />
      ))}
    </span>
  )
})

interface TrimHandleProps {
  side: TrimSide
  layer: EditLayer
  /** The seconds shown right now, preview included. */
  start: number
  end: number
  /** Drawn width of the strip. */
  width: number
  pxPerSecond: number
}

/**
 * One end of the selected strip. Dragging it trims the edit inside the seconds
 * it was rendered for; the store is told once, when the drag ends, so a trim
 * is one step to undo. Also a slider, so the keyboard can trim too.
 */
function TrimHandle({ side, layer, start, end, width, pxPerSecond }: TrimHandleProps) {
  const trimLayer = useStudio((s) => s.trimLayer)
  // Where the pointer went down, and the time this end was at then.
  const drag = useRef<{ x: number; from: number } | null>(null)
  const value = side === 'start' ? start : end
  const fits = (time: number) => clampTrim(side, time, layer, useStudio.getState().layers)

  const finish = (commit: boolean) => {
    const { trim, setTrim } = useTimelineHover.getState()
    drag.current = null
    setTrim(null)
    if (!commit || !trim || trim.id !== layer.id) return
    if (trim.start !== layer.start || trim.end !== layer.end) trimLayer(layer.id, trim.start, trim.end)
  }

  const limits = trimLimits(side, layer, [])
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={side === 'start' ? 'Edit start' : 'Edit end'}
      aria-orientation="horizontal"
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      aria-valuenow={value}
      aria-valuetext={formatTimecode(value)}
      className={`absolute inset-y-0 flex cursor-ew-resize touch-none items-end rounded-[10px] ${
        side === 'start' ? 'left-0 justify-start' : 'right-0 justify-end'
      }`}
      style={{ width: Math.min(HANDLE_WIDTH, width / 2) }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, from: value }
      }}
      onPointerMove={(event) => {
        const current = drag.current
        if (!current || !event.currentTarget.hasPointerCapture(event.pointerId) || pxPerSecond <= 0) return
        const next = fits(current.from + (event.clientX - current.x) / pxPerSecond)
        useTimelineHover.getState().setTrim({ id: layer.id, ...next })
      }}
      onPointerUp={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        const step = (event.shiftKey ? 1 : 0.1) * (event.key === 'ArrowLeft' ? -1 : 1)
        const next = fits(value + step)
        // One key press, one step in the history.
        if (next.start !== layer.start || next.end !== layer.end) trimLayer(layer.id, next.start, next.end)
      }}
    >
      {width >= GRIPS_FROM_WIDTH && (
        <span
          aria-hidden="true"
          className="mx-1 w-[3px] rounded-full bg-seed"
          style={{ height: 18, marginBottom: STRIP_BORDER + (FRAMES_HEIGHT - 18) / 2 }}
        />
      )}
    </div>
  )
}

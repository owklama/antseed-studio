import { ChevronRight, Sparkles } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { LIVE_TOOLS, NO_OFFERS, useLive } from '../../live'
import { TOOLS, getTool } from '../../studio/catalog'
import { toolPreview } from '../../studio/demo'
import { KIND_LOOK } from '../../studio/kinds'
import { useStudio } from '../../studio/store'
import type { EditKind } from '../../studio/types'
import { ClipLoop } from './ClipLoop'
import { LIT_SURFACE, PRESSABLE } from './surfaces'
import { toolFacts } from './toolFacts'
import { tileGate, type TileGate } from './toolGate'

/**
 * From the grid's right edge to the card that explains a tile. The stage begins
 * 20px from the column, so this lands the card just inside it.
 */
const HINT_GAP_PX = 24
/** The card starts a little above its tile, and never closer than this to the window's edges. */
const HINT_RISE_PX = 14
const HINT_MARGIN_PX = 8

/**
 * The tags on a before-and-after preview, set like the viewer's picture tags
 * (heavy, capitalised and leaning) but smaller, for a box a third the size.
 */
const PREVIEW_TAG =
  'absolute top-2 rounded-[3px] px-[5px] py-px font-display text-2xs leading-[0.875rem] font-bold uppercase italic'

/** Whether a tool's tile opens, from what the live store knows right now. */
function useTileGate(kind: EditKind): TileGate {
  const live = useLive((s) => s.mode === 'live')
  const tool = useLive((s) => s.tools[kind])
  return tileGate({ live, wired: LIVE_TOOLS[kind] !== undefined, tool })
}

/** Which tile is explained and where its card goes. */
interface Hint {
  kind: EditKind
  left: number
  /** Where the top of the card would like to be; it is moved up if the card would leave the window. */
  top: number
}

interface ToolGridProps {
  /** No video is ready: the tiles show what exists but cannot be pressed. */
  disabled: boolean
  /** Id of the line that says why the tiles are disabled, read out with each tile. */
  disabledReasonId: string
}

/**
 * The eight tools as a grid of tiles. Pointing at a tile, or tabbing to it,
 * explains it in a card beside the column. A tool that cannot make an edit
 * keeps its tile, marked, and says why when it is pressed.
 */
export function ToolGrid({ disabled, disabledReasonId }: ToolGridProps) {
  const openTool = useStudio((s) => s.openTool)
  const gridRef = useRef<HTMLUListElement>(null)
  const [hint, setHint] = useState<Hint | null>(null)
  // The card last shown. It stays in the page, hidden, once the first one has
  // opened, so coming back to the same tile finds its clip already loaded.
  const [lastHint, setLastHint] = useState<Hint | null>(null)
  // The tool last pressed that could not open. Why is said under the grid.
  const [refused, setRefused] = useState<EditKind | null>(null)
  const ids = useId()
  const showing = hint !== null

  useEffect(() => {
    if (!showing) return
    // The card is placed from a measurement of the tile. Once the tiles scroll
    // or the window changes size that measurement is stale, so put it away.
    const hide = () => setHint(null)
    const onScroll = (event: Event) => {
      // Scroll events do not bubble, so listen in the capture phase and keep
      // only those from something the grid sits inside (the timeline scrolls too).
      if (event.target instanceof Node && event.target.contains(gridRef.current)) hide()
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', hide)
    }
  }, [showing])

  function show(kind: EditKind, tile: HTMLElement) {
    const grid = gridRef.current
    if (!grid) return
    const next: Hint = {
      kind,
      // Beside the whole grid, not the tile, so the card never covers the neighbouring tile.
      left: grid.getBoundingClientRect().right + HINT_GAP_PX,
      top: tile.getBoundingClientRect().top - HINT_RISE_PX,
    }
    setHint(next)
    setLastHint(next)
  }

  function hide(kind: EditKind) {
    setHint((current) => (current?.kind === kind ? null : current))
  }

  return (
    <>
      <ul ref={gridRef} className="grid grid-cols-2 gap-x-3 gap-y-2">
        {TOOLS.map((tool) => (
          <li key={tool.kind} className="relative">
            <ToolTile
              kind={tool.kind}
              aboutId={`${ids}-${tool.kind}`}
              disabled={disabled}
              disabledReasonId={disabledReasonId}
              onOpen={() => {
                setRefused(null)
                openTool(tool.kind)
              }}
              onRefuse={() => setRefused(tool.kind)}
              onShow={(tile) => show(tool.kind, tile)}
              onHide={() => hide(tool.kind)}
            />
          </li>
        ))}
      </ul>

      {/* Always in the page, so a screen reader is already listening when a reason is put in it. */}
      <p role="status" className="mt-2 px-1 text-xs text-ink-2 empty:hidden">
        {refused && !disabled ? <Refusal kind={refused} /> : null}
      </p>

      {lastHint ? <ToolHint hint={lastHint} open={showing} /> : null}
    </>
  )
}

/** Why a pressed tool did not open, read from the store so it goes away by itself once the tool can be used. */
function Refusal({ kind }: { kind: EditKind }) {
  const gate = useTileGate(kind)
  return gate.closed ? gate.reason : null
}

interface ToolTileProps {
  kind: EditKind
  /** Id for the words that describe the tool to a screen reader. */
  aboutId: string
  disabled: boolean
  disabledReasonId: string
  onOpen: () => void
  /** Pressed while it cannot make an edit. */
  onRefuse: () => void
  onShow: (tile: HTMLElement) => void
  onHide: () => void
}

/** One tool as a tile. It reads its own availability, so a change to one tool redraws one tile. */
function ToolTile({ kind, aboutId, disabled, disabledReasonId, onOpen, onRefuse, onShow, onHide }: ToolTileProps) {
  const tool = getTool(kind)
  const Icon = KIND_LOOK[kind].icon
  const gate = useTileGate(kind)
  const offers = useLive((s) => s.offers[kind]) ?? NO_OFFERS
  const off = disabled || gate.closed
  return (
    <>
      <button
        type="button"
        // Not the `disabled` attribute: a disabled button cannot be focused or
        // pointed at, and the card that explains the tool must still open.
        aria-disabled={off || undefined}
        aria-describedby={disabled ? `${disabledReasonId} ${aboutId}` : aboutId}
        onClick={() => {
          // No video yet: the store keeps the choice and opens the tool when one is in.
          if (disabled) return onOpen()
          if (gate.closed) onRefuse()
          else onOpen()
        }}
        onPointerEnter={(event) => onShow(event.currentTarget)}
        onPointerLeave={onHide}
        onFocus={(event) => {
          // Only for the keyboard: a click also focuses, and the pointer already opened the card.
          if (event.currentTarget.matches(':focus-visible')) onShow(event.currentTarget)
        }}
        onBlur={onHide}
        // 82px tall, and 11px of padding inside the 1px edge, so the icon and
        // the name sit 12px in from the tile's outer edges.
        className={`flex h-[5.125rem] w-full flex-col justify-between rounded-card p-[11px] text-left ${LIT_SURFACE} ${
          off ? 'cursor-not-allowed' : PRESSABLE
        } ${disabled ? 'opacity-45' : ''}`}
      >
        <span className={`flex items-center justify-between ${gate.closed && !disabled ? 'text-ink-3' : ''}`}>
          <Icon size={16} aria-hidden />
          {gate.closed ? (
            // In place of the arrow: this tile leads nowhere for now.
            <span className="rounded-[5px] bg-white/8 px-1.5 text-2xs leading-4 font-medium text-ink-2">Not available</span>
          ) : (
            <ChevronRight size={16} className="mr-0.5 text-ink-3" aria-hidden />
          )}
        </span>
        {/* A 20px line puts the baseline 17px above the tile's bottom edge. */}
        <span
          className={`text-sm leading-5 font-medium tracking-[0.1px] whitespace-nowrap ${gate.closed && !disabled ? 'text-ink-3' : ''}`}
        >
          {tool.label}
        </span>
      </button>
      {/* What the card says, for screen readers, which do not get the card. */}
      <span id={aboutId} className="sr-only">
        {[tool.description, ...(gate.closed ? [gate.reason ?? ''] : toolFacts(offers).map((fact) => `${fact}.`))].join(' ')}
      </span>
    </>
  )
}

interface ToolHintProps {
  hint: Hint
  /** False once the pointer has left: the card stays in the page, hidden, with its video paused. */
  open: boolean
}

/**
 * The card that explains a tile: a short clip of the tool at work, then what
 * the tool does and what it costs, or why it cannot be used. One card serves
 * all eight tiles.
 */
function ToolHint({ hint, open }: ToolHintProps) {
  const ref = useRef<HTMLDivElement>(null)
  const tool = getTool(hint.kind)
  const gate = useTileGate(hint.kind)
  const offers = useLive((s) => s.offers[hint.kind]) ?? NO_OFFERS
  // Prices come from the sellers listed right now; a tool that cannot run shows its reason in their place.
  const facts = gate.closed ? [] : toolFacts(offers)

  useLayoutEffect(() => {
    const card = ref.current
    if (!card || !open) return
    // The card's height depends on its words, so it is measured here, before
    // it is painted, and kept inside the window. `top` is set only here, never
    // through React, so a re-render cannot put it back.
    const lowest = window.innerHeight - card.offsetHeight - HINT_MARGIN_PX
    card.style.top = `${Math.max(HINT_MARGIN_PX, Math.min(hint.top, lowest))}px`
  }, [hint, open])

  return (
    <div
      ref={ref}
      aria-hidden
      hidden={!open}
      // Fixed, because the column it belongs to scrolls and clips. It must not
      // take the pointer, or reaching for it would close it and flicker.
      className="pointer-events-none fixed z-50 w-65 rounded-card border border-line bg-well p-1 shadow-[0_18px_48px_rgb(0_0_0/0.7)]"
      style={{ left: hint.left }}
    >
      {/* Keyed by tool: a new tool gets a new video, so the card can never show the last tool's clip. */}
      <ToolClip key={hint.kind} kind={hint.kind} playing={open} />
      <div className="px-2.5 pt-2.5 pb-2">
        <p className="text-base font-medium">{tool.label}</p>
        <p className="mt-0.5 text-ink-2">{tool.description}</p>
        {gate.closed ? (
          <p className="mt-2.5 rounded-[8px] bg-raised px-2 py-1.5 text-xs text-ink-2">{gate.reason}</p>
        ) : facts.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {facts.map((fact) => (
              <span key={fact} className="tnum inline-flex h-7 items-center rounded-[8px] bg-raised px-2 text-xs">
                {fact}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * A tool's clip in the box at the top of its card, with what the clip needs
 * said about it drawn on top. If the clip cannot be loaded the box stays
 * empty and the rest of the card is unchanged.
 */
function ToolClip({ kind, playing }: { kind: EditKind; playing: boolean }) {
  const preview = toolPreview(kind)
  return (
    <div className="relative aspect-[16/10] overflow-hidden rounded-ctl bg-raised">
      {/* The tags and the caption describe the picture, so they wait for it and are not drawn over an empty box. */}
      <ClipLoop kind={kind} playing={playing}>
        {preview.split ? (
          <>
            {/* The clip is the original on the left and the result on the right, meeting at the centre. */}
            <div className="absolute inset-y-0 left-1/2 w-px bg-white" />
            <span className={`${PREVIEW_TAG} left-2 bg-paper text-on-paper`}>Input</span>
            <span className={`${PREVIEW_TAG} right-2 bg-seed text-on-seed`}>Final</span>
          </>
        ) : null}
        {preview.caption ? (
          // The direction that produced what the clip shows.
          <p className="absolute bottom-2 left-2 flex h-[22px] max-w-[calc(100%-1rem)] items-center gap-1 rounded-full bg-black/65 px-2 text-2xs text-ink backdrop-blur-sm">
            <Sparkles size={11} className="shrink-0" aria-hidden />
            <span className="truncate">{preview.caption}</span>
          </p>
        ) : null}
      </ClipLoop>
    </div>
  )
}

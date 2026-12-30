import { create } from 'zustand'
import type { HoverTarget, TrimPreview } from './focus'

/**
 * How long the hover outlives the pointer. A strip and its add slot sit in
 * different lanes with a gap between; this bridges the trip from one to the other.
 */
export const HOVER_CLOSE_MS = 120

interface TimelineHover {
  target: HoverTarget | null
  trim: TrimPreview | null
  /** The pointer or the keyboard focus arrived on something. */
  enter: (target: HoverTarget) => void
  /** Still inside the same hover region (the add slot): cancel a pending close. */
  hold: () => void
  /** Left; the hover ends after a short delay unless something is entered first. */
  leave: () => void
  clear: () => void
  setTrim: (trim: TrimPreview | null) => void
}

let closing: ReturnType<typeof setTimeout> | undefined

function sameTarget(a: HoverTarget | null, b: HoverTarget): boolean {
  if (!a || a.kind !== b.kind) return false
  if (a.kind === 'layer') return a.id === (b as { id: string }).id
  const other = b as { start: number; end: number }
  return a.start === other.start && a.end === other.end
}

/*
  What the pointer is on, kept beside the studio store rather than in it: it is
  the timeline's own passing state, nothing another region needs or should undo.
*/
export const useTimelineHover = create<TimelineHover>()((set, get) => ({
  target: null,
  trim: null,
  enter: (target) => {
    clearTimeout(closing)
    // The film reports on every pointer move; only a real change should reach subscribers.
    if (!sameTarget(get().target, target)) set({ target })
  },
  hold: () => clearTimeout(closing),
  leave: () => {
    clearTimeout(closing)
    closing = setTimeout(() => set({ target: null }), HOVER_CLOSE_MS)
  },
  clear: () => {
    clearTimeout(closing)
    if (get().target !== null) set({ target: null })
  },
  setTrim: (trim) => set({ trim }),
}))

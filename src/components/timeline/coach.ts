import { create } from 'zustand'
import { clamp } from '../../studio/timeline'

/*
  The tip shown the first time an edit is being composed: what the draft strip
  is and how to move it. Once it has gone away it stays away, which is
  remembered in the browser. Its own small store, beside the studio's: it is
  nothing the project holds or should undo.
*/

const SEEN_KEY = 'antseed-studio.draft-tip-seen'

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>
type Eraser = Pick<Storage, 'removeItem'>

/** Whether the tip has been seen. Storage that is missing or refuses to be read counts as seen: better no tip than one that returns on every visit. */
export function readSeen(storage: Reader | undefined): boolean {
  if (!storage) return true
  try {
    return storage.getItem(SEEN_KEY) !== null
  } catch {
    return true
  }
}

export function writeSeen(storage: Writer | undefined): void {
  try {
    storage?.setItem(SEEN_KEY, '1')
  } catch {
    // Nothing to do: it is still gone for this visit.
  }
}

/** Forgets that the tip was seen, so it shows again. */
export function eraseSeen(storage: Eraser | undefined): void {
  try {
    storage?.removeItem(SEEN_KEY)
  } catch {
    // Nothing to do: it still shows again for this visit.
  }
}

function browserStorage(): Storage | undefined {
  try {
    // Reading the property itself can throw where storage is blocked.
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

interface CoachState {
  seen: boolean
  /** The tip has done its job (closed, Escape, or the draft was dragged). It does not come back. */
  dismiss: () => void
  /** Brings the tip back, as if it had never been seen. Settings asks for this. */
  showAgain: () => void
}

export const useCoach = create<CoachState>()((set, get) => ({
  seen: readSeen(browserStorage()),
  dismiss: () => {
    if (get().seen) return
    set({ seen: true })
    writeSeen(browserStorage())
  },
  showAgain: () => {
    set({ seen: false })
    eraseSeen(browserStorage())
  },
}))

/** The tip shows while an edit is being composed, until it has been seen. */
export function coachShows(o: { seen: boolean; composing: boolean; hasDraft: boolean }): boolean {
  return !o.seen && o.composing && o.hasDraft
}

export const COACH_WIDTH = 256
/** Between the tip and the draft strip under it. */
export const COACH_GAP = 8
/** Kept between the tip and the edges of the stage. */
const COACH_EDGE = 8

/**
 * Where the tip goes, measured from the top left of the tracks: centred over
 * the draft and just above it, held inside the tracks sideways and inside the
 * stage upwards. On a stage too short for it, it comes down over the draft rather than be cut off.
 */
export function coachPlacement(o: {
  /** The draft as it sits in the tracks, scrolling and gutter included. */
  draftLeft: number
  draftWidth: number
  draftTop: number
  cardHeight: number
  /** Width of the tracks, which is the width of the stage. */
  boxWidth: number
  /** From the stage's top edge down to the top of the tracks. */
  roomAbove: number
}): { left: number; top: number } {
  const centred = o.draftLeft + o.draftWidth / 2 - COACH_WIDTH / 2
  const left = clamp(centred, COACH_EDGE, Math.max(COACH_EDGE, o.boxWidth - COACH_WIDTH - COACH_EDGE))
  const wanted = o.draftTop - COACH_GAP - o.cardHeight
  return { left, top: Math.max(wanted, COACH_EDGE - o.roomAbove) }
}

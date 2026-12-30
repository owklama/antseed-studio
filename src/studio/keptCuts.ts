/**
 * Keeps the cuts made in a video across a reload. They are written to this
 * browser under the video's id in the asset library, and put back when that
 * video is opened again. The built-in sample is not in the library, so its
 * cuts are not kept.
 */

export const CUTS_KEY = 'antseed-studio.cuts'
/** Videos whose cuts are kept. The one cut longest ago gives way to a new one. */
export const MAX_KEPT_VIDEOS = 50

/** Cut times by library id, oldest written first. */
export type KeptCuts = Record<string, number[]>

/** Reads what was written, keeping only lists of numbers. */
export function readKeptCuts(raw: string | null): KeptCuts {
  if (!raw) return {}
  let saved: unknown
  try {
    saved = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {}
  const kept: KeptCuts = {}
  for (const [id, cuts] of Object.entries(saved)) {
    if (!Array.isArray(cuts)) continue
    const times = cuts.filter((time): time is number => typeof time === 'number' && Number.isFinite(time))
    if (times.length > 0) kept[id] = times
  }
  return kept
}

/** `kept` with one video's cuts replaced, that video moved to the newest place, and the oldest dropped past the limit. */
export function withCuts(kept: KeptCuts, assetId: string, cuts: readonly number[]): KeptCuts {
  const { [assetId]: _old, ...others } = kept
  const next: KeptCuts = cuts.length > 0 ? { ...others, [assetId]: [...cuts] } : others
  const ids = Object.keys(next)
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_KEPT_VIDEOS))) delete next[id]
  return next
}

interface StudioSide {
  clip: { id: string; sourceAssetId?: string | null } | null
  cuts: readonly number[]
  restoreCuts(clipId: string, cuts: readonly number[]): void
}

export interface KeepCutsDeps {
  store: Pick<Storage, 'getItem' | 'setItem'>
  studio: { getState(): StudioSide; subscribe(listener: (state: StudioSide) => void): () => void }
}

/** Start keeping cuts. Returns the way to stop. */
export function startKeepingCuts({ store, studio }: KeepCutsDeps): () => void {
  const read = (): KeptCuts => {
    try {
      return readKeptCuts(store.getItem(CUTS_KEY))
    } catch {
      return {}
    }
  }
  /** The opened video whose kept cuts were already put back. */
  let restoredClip: string | null = null
  let writtenFor: string | null = null
  let written: readonly number[] | null = null

  const look = (state: StudioSide) => {
    const { clip } = state
    const assetId = clip?.sourceAssetId ?? null
    // A video is known by its id in the library, which it gets a moment after it opens.
    if (!clip || assetId === null) return
    if (restoredClip !== clip.id) {
      restoredClip = clip.id
      writtenFor = assetId
      written = null
      const kept = read()[assetId]
      // Putting them back changes the store, which comes through here again and writes the whole list.
      if (kept) return state.restoreCuts(clip.id, kept)
    }
    if (writtenFor === assetId && written === state.cuts) return
    const first = written === null
    writtenFor = assetId
    written = state.cuts
    // A video opened with no cuts and none kept has nothing to write.
    if (first && state.cuts.length === 0 && !(assetId in read())) return
    try {
      // Read again first: another tab may have kept another video's cuts since.
      store.setItem(CUTS_KEY, JSON.stringify(withCuts(read(), assetId, state.cuts)))
    } catch {
      // Storage is full or switched off: a reload starts without the cuts, as it did before.
    }
  }

  look(studio.getState())
  return studio.subscribe(look)
}

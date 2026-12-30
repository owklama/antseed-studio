import type { StudioState } from '../../studio/store'
import { assignTrack } from '../../studio/timeline'

// One shared array for "no thumbnails": a selector must return the same value every call.
const NO_THUMBNAILS: string[] = []

export function selectThumbnails(state: StudioState): string[] {
  return state.clip?.thumbnails ?? NO_THUMBNAILS
}

/** Width over height of the footage. */
export function selectAspect(state: StudioState): number {
  const clip = state.clip
  return clip && clip.height > 0 ? clip.width / clip.height : 16 / 9
}

/** The lane the selected seconds would land in as an edit, or null with nothing selected. */
export function selectDraftTrack(state: StudioState): number | null {
  return state.range ? assignTrack(state.layers, state.range, state.rangeFloor) : null
}

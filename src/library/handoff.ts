import { create } from 'zustand'

/**
 * A file on its way from the library to another page: a picture to animate, a
 * picture to work from, a video to edit. The page that receives it takes it
 * once, the way `usePage.takeRequestedModel` works.
 */
export interface Handoff {
  to: 'video-first-frame' | 'video-source' | 'image-source' | 'editor-clip'
  assetId: string
  /** For `video-source`: what the Video page is to do with the video. */
  mode?: SourceMode
}

/** The Video page's modes that work on a video you have. */
export type SourceMode = 'edit' | 'extend' | 'lipsync' | 'upscale'

interface HandoffState {
  pending: Handoff | null
  give: (handoff: Handoff) => void
  /** The waiting file if it is meant for `to`, cleared as it is returned. */
  take: (to: Handoff['to']) => Handoff | null
}

export const useHandoff = create<HandoffState>()((set, get) => ({
  pending: null,
  give: (handoff) => set({ pending: handoff }),
  take: (to) => {
    const { pending } = get()
    if (pending?.to !== to) return null
    set({ pending: null })
    return pending
  },
}))

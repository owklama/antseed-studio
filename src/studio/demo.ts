import type { EditKind } from './types'

/*
  The example video: the Antseed trailer. Wherever the app needs to show a
  video that is not the user's own (the walkthrough, the tool previews, the
  "try it" button on the empty stage), it shows this one. The files are in
  `public/demo/`.
*/

const BASE = `${import.meta.env.BASE_URL}demo/`

export const DEMO = {
  name: 'Antseed trailer',
  /** File name given to the clip when the trailer is opened in the editor. */
  fileName: 'antseed-trailer.mp4',
  /** 1280 × 720 with sound. For opening in the editor and for large previews. */
  url: `${BASE}antseed-trailer.mp4`,
  /** One frame at 1280 × 720, to show before a video has loaded. */
  posterUrl: `${BASE}poster.jpg`,
  /** Seconds. */
  duration: 27.6,
  width: 1280,
  height: 720,
  /** Twenty-four frames, 96 pixels tall, taken at the middle of equal slices: what the timeline shows for an opened video. */
  thumbnails: Array.from({ length: 24 }, (_, index) => `${BASE}thumbs/${String(index + 1).padStart(2, '0')}.jpg`),
  /** Twelve evenly spaced frames at 256 × 144, in order, for film strips. */
  frames: Array.from({ length: 12 }, (_, index) => `${BASE}frames/${String(index + 1).padStart(2, '0')}.jpg`),
} as const

/**
 * A tool's preview: a short silent loop cut from the trailer and treated to
 * show what that tool does. The files are in `public/demo/tools/`, one MP4 and
 * one JPEG (its first frame) per tool, all 480 × 300.
 */
export interface ToolPreview {
  url: string
  /** The clip's first frame, to show until the video has loaded. */
  posterUrl: string
  /**
   * True when the clip is one picture with the edit applied to its right half
   * only, the seam exactly at the centre: the original on the left, the result
   * on the right. False when the whole frame shows the result (a camera move
   * has no "before" half).
   */
  split: boolean
  /** The direction that was given, shown as a caption on the preview. Null when the tool takes none. */
  caption: string | null
}

const TOOL_PREVIEWS: Record<EditKind, Pick<ToolPreview, 'split' | 'caption'>> = {
  prompt: { split: true, caption: 'Make it a comic-book drawing' },
  'swap-person': { split: true, caption: null },
  location: { split: true, caption: 'A snowfield at night' },
  relight: { split: true, caption: 'Golden hour' },
  camera: { split: false, caption: 'Push in' },
  angle: { split: false, caption: 'Low angle, then close-up' },
  upscale: { split: true, caption: '360p to 4K' },
  extend: { split: false, caption: null },
}

/** The preview that shows what a tool does. */
export function toolPreview(kind: EditKind): ToolPreview {
  return {
    url: `${BASE}tools/${kind}.mp4`,
    posterUrl: `${BASE}tools/${kind}.jpg`,
    ...TOOL_PREVIEWS[kind],
  }
}

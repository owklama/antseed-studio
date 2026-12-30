import { addAsset } from '../library'
import { loadClipFromFile, makeThumbnails, type LoadClipResult } from './media'
import { useStudio } from './store'

/** What to tell the user when a file cannot be opened. */
export const OPEN_CLIP_ERRORS: Record<Exclude<LoadClipResult, { ok: true }>['reason'], string> = {
  'not-video': 'That file is not a video. Choose an MP4, MOV or WebM.',
  'too-long': 'Videos can be up to 10 minutes. This one is longer.',
  unreadable: 'Your browser could not read this video. Try exporting it as MP4 (H.264).',
}

/** Counts opens, so one that was overtaken by a newer one can step aside. */
let latestOpen = 0

/** Puts an opened video in the asset library and resolves to its id there. The same file opened twice is stored once. */
export type KeepClip = (file: File, facts: { width: number; height: number; duration: number }) => Promise<{ id: string }>

const keepInLibrary: KeepClip = (file, facts) => addAsset({ origin: 'uploaded', kind: 'video', blob: file, name: file.name, meta: facts })

/**
 * Keep the opened video in Assets, after it is already open. Storing never
 * holds up or fails the opening: when it works the clip learns its id there
 * (`Clip.sourceAssetId`), and when it does not the room only gets a quiet
 * notice. The built-in sample never comes through here.
 */
export function keepOpenedClip(file: File, clip: { id: string; width: number; height: number; duration: number }, keep: KeepClip = keepInLibrary): Promise<void> {
  return Promise.resolve()
    .then(() => keep(file, { width: clip.width, height: clip.height, duration: clip.duration }))
    .then((asset) => useStudio.getState().setClipAsset(clip.id, asset.id))
    .catch((cause: unknown) => {
      const studio = useStudio.getState()
      if (studio.clip?.id !== clip.id) return
      const reason = cause instanceof Error && cause.message ? cause.message : 'the browser refused to store it'
      studio.setNotice(`The video is open, but it could not be kept in Assets: ${reason}`)
    })
}

/**
 * Open a video file in the room. While its frames are read the store's
 * `opening` carries the name, a poster frame and the progress, and the stage
 * shows that instead of the editor. When every frame is in, the video replaces
 * the current project. Returns an error message to show, or null. The file is
 * then kept in Assets in the background (`keepOpenedClip`).
 */
export async function openClipFile(file: File, keep?: KeepClip): Promise<string | null> {
  latestOpen += 1
  const open = latestOpen
  const { setOpening } = useStudio.getState()
  setOpening({ name: file.name, duration: null, poster: null, progress: 0 })

  const result = await loadClipFromFile(file)
  if (open !== latestOpen) {
    if (result.ok) URL.revokeObjectURL(result.clip.url)
    return null
  }
  if (!result.ok) {
    setOpening(null)
    return OPEN_CLIP_ERRORS[result.reason]
  }

  const { clip } = result
  setOpening({ name: clip.name, duration: clip.duration, poster: null, progress: 0 })
  const thumbnails = await makeThumbnails(clip, (frames, total) => {
    if (open !== latestOpen) return
    setOpening({ name: clip.name, duration: clip.duration, poster: frames[0], progress: frames.length / total })
  })
  if (open !== latestOpen) {
    URL.revokeObjectURL(clip.url)
    return null
  }
  useStudio.getState().loadClip({ ...clip, thumbnails })
  void keepOpenedClip(file, clip, keep)
  return null
}

/** Stop reading in a video that has not opened yet. */
export function cancelOpening() {
  latestOpen += 1
  useStudio.getState().setOpening(null)
}

import { useEffect, useSyncExternalStore } from 'react'
import { makeThumbnails } from '../../studio/media'
import { useStudio } from '../../studio/store'
import type { EditLayer } from '../../studio/types'

/*
  Frames of a real edit's finished video, for its strip. They are drawn once
  per result, the first time a strip asks, and kept for as long as the page is
  open. Until they exist (and if the video cannot be read) the strip shows the
  original footage with the tool's tint, as a sample edit does.
*/

/** One shared array for "none yet": the hook must hand back the same value every time. */
const NONE: readonly string[] = []

const frames = new Map<string, readonly string[]>()
/** Videos asked for already, whether they are being read, were read, or could not be. Never asked twice. */
const asked = new Set<string>()
/** A result under a new address (the page made its link again) may be asked for once more. */
const askKey = (source: { resultId: string; url: string }) => `${source.resultId} ${source.url}`
const listeners = new Set<() => void>()
/** One video is read at a time: each read seeks through a whole file. */
let queue: Promise<void> = Promise.resolve()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The frames read for a result so far: all of them or none. */
export function resultFrames(resultId: string | null): readonly string[] {
  return (resultId && frames.get(resultId)) || NONE
}

/** Put a result's frames in the cache. Used by the reader below, and by tests in place of it. */
export function setResultFrames(resultId: string, next: readonly string[]): void {
  frames.set(resultId, next)
  for (const listener of listeners) listener()
}

/** Forget everything. For tests. */
export function clearResultFrames(): void {
  frames.clear()
  asked.clear()
  for (const listener of listeners) listener()
}

export interface ResultSource {
  resultId: string
  url: string
  /** Length of the finished video in seconds: the seconds the edit was made for. */
  seconds: number
}

/** The finished video of a real edit, or null for a sample, an edit still under way, or one whose video is not loaded. */
export function resultSource(layer: Pick<EditLayer, 'live' | 'fullStart' | 'fullEnd'>): ResultSource | null {
  const live = layer.live
  if (!live || live.phase !== 'delivered' || !live.resultId || !live.resultUrl) return null
  const seconds = layer.fullEnd - layer.fullStart
  return seconds > 0 ? { resultId: live.resultId, url: live.resultUrl, seconds } : null
}

/**
 * The finished video's real size, when it was recorded at delivery. An edit can
 * come back in another shape than the footage it was made from (832 by 480 from
 * a 16:9 source, say), so its frames are drawn in its own shape, not the clip's.
 */
export function resultSize(layer: Pick<EditLayer, 'live'>): { width: number; height: number } | null {
  const width = layer.live?.resultWidth
  const height = layer.live?.resultHeight
  return width && height && width > 0 && height > 0 ? { width, height } : null
}

/** Width over height of a layer's finished video; the footage's own when the result's size is not on record. */
export function resultAspect(layer: Pick<EditLayer, 'live'>, footageAspect: number): number {
  const size = resultSize(layer)
  return size ? size.width / size.height : footageAspect
}

/** Read a result's frames unless that was already asked. Returns true when a read was started. */
export function requestResultFrames(
  source: ResultSource,
  picture: { width: number; height: number },
  read: typeof makeThumbnails = makeThumbnails,
): boolean {
  if (frames.has(source.resultId) || asked.has(askKey(source))) return false
  asked.add(askKey(source))
  queue = queue.then(async () => {
    try {
      let total = 0
      const out = await read({ url: source.url, duration: source.seconds, ...picture }, (_, count) => {
        total = count
      })
      // The reader hands back what it has when a frame fails. Half a strip of frames would be laid
      // along the whole edit and show the wrong moments, so only a full set is kept.
      if (out.length > 0 && out.length === total) setResultFrames(source.resultId, out)
    } catch {
      // The strip keeps the original footage and the tool's tint.
    }
  })
  return true
}

/** The frames of a layer's finished video, asking for them to be read on first use. Empty until they are ready. */
export function useResultFrames(layer: EditLayer): readonly string[] {
  const source = resultSource(layer)
  const resultId = source?.resultId ?? null
  const url = source?.url ?? null
  const seconds = source?.seconds ?? 0
  const size = resultSize(layer)
  const width = size?.width ?? 0
  const height = size?.height ?? 0
  useEffect(() => {
    if (!resultId || !url) return
    const clip = useStudio.getState().clip
    // Without an open video there is no strip to draw on anyway.
    if (!clip) return
    // The result's own size where it is on record. The clip's is the stand-in for an older result.
    const picture = width > 0 && height > 0 ? { width, height } : { width: clip.width, height: clip.height }
    requestResultFrames({ resultId, url, seconds }, picture)
  }, [resultId, url, seconds, width, height])
  const get = () => resultFrames(resultId)
  return useSyncExternalStore(subscribe, get, get)
}

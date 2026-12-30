import type { Clip } from './types'
import { newId } from '../lib/id'

/** Longest video the room takes, in seconds. */
export const MAX_CLIP_SECONDS = 10 * 60

/** Frames drawn for the film strip: `Clip.thumbnails` has this many once a video is fully read in. */
export const THUMBNAIL_COUNT = 24
const THUMBNAIL_HEIGHT = 96

export type LoadClipResult =
  | { ok: true; clip: Clip }
  | { ok: false; reason: 'not-video' | 'unreadable' | 'too-long' }

/**
 * Read a video file the user picked: its length and size, ready to play from
 * an object URL. Thumbnails are not made here, so the clip opens at once;
 * call `makeThumbnails` afterwards and hand the result to the store.
 */
export async function loadClipFromFile(file: File): Promise<LoadClipResult> {
  if (!file.type.startsWith('video/')) return { ok: false, reason: 'not-video' }
  const url = URL.createObjectURL(file)
  try {
    const video = await openVideo(url)
    const { duration, videoWidth, videoHeight } = video
    if (!Number.isFinite(duration) || duration <= 0 || videoWidth === 0) {
      URL.revokeObjectURL(url)
      return { ok: false, reason: 'unreadable' }
    }
    if (duration > MAX_CLIP_SECONDS) {
      URL.revokeObjectURL(url)
      return { ok: false, reason: 'too-long' }
    }
    return {
      ok: true,
      clip: {
        id: newId('clip'),
        name: file.name,
        url,
        duration,
        width: videoWidth,
        height: videoHeight,
        thumbnails: [],
      },
    }
  } catch {
    URL.revokeObjectURL(url)
    return { ok: false, reason: 'unreadable' }
  }
}

/**
 * Draw evenly spaced frames of a clip as small JPEG data URLs. Slow for long
 * clips, so it runs after the clip is already on screen. Returns what it has
 * if a frame cannot be read.
 */
export async function makeThumbnails(
  clip: Pick<Clip, 'url' | 'duration' | 'width' | 'height'>,
  /** Called after each frame with the frames so far and how many there will be. */
  onFrame?: (frames: readonly string[], total: number) => void,
): Promise<string[]> {
  const out: string[] = []
  try {
    const video = await openVideo(clip.url)
    const canvas = document.createElement('canvas')
    canvas.height = THUMBNAIL_HEIGHT
    // The file's own shape when it can be read: a frame drawn into another shape comes out stretched.
    const shape = video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : clip.width / clip.height
    canvas.width = Math.max(1, Math.round(shape * THUMBNAIL_HEIGHT))
    const context = canvas.getContext('2d')
    if (!context) return out
    for (let i = 0; i < THUMBNAIL_COUNT; i += 1) {
      // Sample the middle of each slice so the first frame is not a black fade-in.
      const time = ((i + 0.5) / THUMBNAIL_COUNT) * clip.duration
      await seek(video, time)
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      out.push(canvas.toDataURL('image/jpeg', 0.7))
      onFrame?.(out, THUMBNAIL_COUNT)
    }
  } catch {
    // A partial strip is better than none.
  }
  return out
}

/** Tall enough to stay sharp in a preset's tile, where the frame is enlarged, on a dense screen. */
const FRAME_HEIGHT = 540

/**
 * One frame of a clip as a JPEG data URL, large enough to be looked at: the
 * film strip's frames are made for a strip 96px tall and go soft at any size
 * above it. Never taller than the video itself. Null if the frame cannot be read.
 */
export async function grabFrame(url: string, time: number): Promise<string | null> {
  try {
    const video = await openVideo(url)
    if (video.videoWidth === 0 || video.videoHeight === 0) return null
    const last = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.05) : time
    await seek(video, Math.min(Math.max(0, time), last))
    const canvas = document.createElement('canvas')
    canvas.height = Math.min(FRAME_HEIGHT, video.videoHeight)
    canvas.width = Math.max(1, Math.round((video.videoWidth / video.videoHeight) * canvas.height))
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    return null
  }
}

function openVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.addEventListener('loadeddata', () => resolve(video), { once: true })
    video.addEventListener('error', () => reject(new Error('Video could not be read')), { once: true })
    video.src = url
  })
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    video.addEventListener('seeked', () => resolve(), { once: true })
    video.addEventListener('error', () => reject(new Error('Seek failed')), { once: true })
    video.currentTime = time
  })
}

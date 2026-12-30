import type { AssetKind, Described } from './types.ts'

/*
  Looking at a file in the browser: its size in pixels, its length, and a small
  JPEG to show in the grid. This is the only part of the library that needs a
  real browser (image decoding, a video element, a canvas), so it is one
  function the library is handed, and tests hand it a plain one.
*/

/** Longest side of a poster, in pixels. Large enough for a tile on a dense screen, small enough to keep in the record. */
export const POSTER_SIDE = 480
const POSTER_QUALITY = 0.78
/** How long to wait for a video to show a frame before giving up on its poster. */
const VIDEO_TIMEOUT_MS = 12_000

const NOTHING: Described = { width: 0, height: 0, duration: null, poster: null }

/** The poster's size for a picture of the given size: scaled down to fit, never up. */
export function posterSize(width: number, height: number, side = POSTER_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, side / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Where in a video to take the poster from: just in, so a black first frame is skipped, but never past the end. */
export function posterMoment(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(0.5, duration / 4)
}

function draw(source: CanvasImageSource, width: number, height: number): string | null {
  const size = posterSize(width, height)
  if (size.width === 0) return null
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(source, 0, 0, size.width, size.height)
  try {
    return canvas.toDataURL('image/jpeg', POSTER_QUALITY)
  } catch {
    return null
  }
}

async function describeImage(blob: Blob): Promise<Described> {
  const bitmap = await createImageBitmap(blob)
  try {
    return { width: bitmap.width, height: bitmap.height, duration: null, poster: draw(bitmap, bitmap.width, bitmap.height) }
  } finally {
    bitmap.close()
  }
}

function describeVideo(blob: Blob): Promise<Described> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    let settled = false
    const finish = (described: Described) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      resolve(described)
    }
    const facts = (): Described => ({
      width: video.videoWidth,
      height: video.videoHeight,
      duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null,
      poster: null,
    })
    // A video the browser can open but not paint still gets its size and length.
    const timer = setTimeout(() => finish(video.videoWidth > 0 ? facts() : NOTHING), VIDEO_TIMEOUT_MS)
    video.onloadedmetadata = () => {
      video.currentTime = posterMoment(video.duration)
    }
    video.onseeked = () => finish({ ...facts(), poster: draw(video, video.videoWidth, video.videoHeight) })
    video.onerror = () => finish(NOTHING)
    video.src = url
  })
}

/**
 * What the browser can tell about a file. Never throws: a file it cannot
 * read is described as unknown, and is still stored.
 */
export async function describeInBrowser(blob: Blob, kind: AssetKind): Promise<Described> {
  if (typeof document === 'undefined') return NOTHING
  try {
    return kind === 'image' ? await describeImage(blob) : await describeVideo(blob)
  } catch {
    return NOTHING
  }
}

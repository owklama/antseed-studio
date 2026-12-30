/**
 * The film-strip frame that shows a moment of the clip. The strip's frames
 * are taken from equal slices of the clip, so a moment falls in exactly one.
 * Null while the frames are still being made.
 */
export function frameAt(thumbnails: readonly string[] | undefined, time: number, duration: number): string | null {
  if (!thumbnails || thumbnails.length === 0) return null
  const share = duration > 0 ? time / duration : 0
  const index = Math.floor(share * thumbnails.length)
  return thumbnails[Math.min(thumbnails.length - 1, Math.max(0, index))]
}

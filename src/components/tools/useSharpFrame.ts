import { useEffect, useState } from 'react'
import { grabFrame } from '../../studio/media'

/** How long the moment has to stay put before a frame is read, so dragging a time does not read one per step. */
const SETTLE_MS = 200

/**
 * The person's own frame at a moment of the clip, sharp enough for the preset
 * tiles. The film strip's frame is shown first, since it is already there,
 * and is replaced once the larger one has been read from the video. While the
 * moment changes, the last sharp frame stays up until the next is ready.
 */
export function useSharpFrame(clipUrl: string | null, time: number, soft: string | null): string | null {
  const [sharp, setSharp] = useState<{ clipUrl: string; frame: string } | null>(null)

  useEffect(() => {
    if (!clipUrl) return
    let current = true
    const timer = window.setTimeout(() => {
      void grabFrame(clipUrl, time).then((frame) => {
        if (current && frame) setSharp({ clipUrl, frame })
      })
    }, SETTLE_MS)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [clipUrl, time])

  return sharp !== null && sharp.clipUrl === clipUrl ? sharp.frame : soft
}

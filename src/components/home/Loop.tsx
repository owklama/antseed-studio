import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../lib/motion'

interface LoopProps {
  /** The clip: short, silent, made to repeat. */
  src: string
  /** Its first frame, shown until the clip has a frame of its own, and instead of it under reduced motion. */
  poster: string
  /** Play while true; pause while false. */
  playing: boolean
  /** `eager` for pictures at the top of the page, `lazy` for the ones further down. */
  loading?: 'eager' | 'lazy'
  /** Start again from the first frame each time it plays: for clips played on hover, which show a before and an after. */
  restart?: boolean
}

/**
 * A silent looping clip that fills the box it is put in (which must be
 * positioned and have a fixed shape, so nothing moves as the files arrive).
 * The still is drawn first and stays under the video, which is see-through
 * until it has a frame; the clip itself is not fetched until it first plays.
 */
export function Loop({ src, poster, playing, loading = 'lazy', restart = false }: LoopProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (!playing) {
      video.pause()
      return
    }
    if (prefersReducedMotion()) return
    if (restart && video.currentTime > 0) video.currentTime = 0
    // Rejected when playback is stopped before it starts, or when the clip cannot be played.
    // Either way the still is what shows, so there is nothing to do.
    video.play().catch(() => {})
  }, [playing, restart])

  return (
    <>
      <img src={poster} alt="" loading={loading} decoding="async" className="absolute inset-0 size-full object-cover" />
      {failed ? null : (
        <video
          ref={videoRef}
          src={src}
          muted
          loop
          playsInline
          preload="none"
          tabIndex={-1}
          aria-hidden
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </>
  )
}

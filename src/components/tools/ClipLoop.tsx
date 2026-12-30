import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toolPreview } from '../../studio/demo'
import type { EditKind } from '../../studio/types'
import { prefersReducedMotion } from '../../lib/motion'

interface ClipLoopProps {
  kind: EditKind
  /** Play from the start while true; pause while false. */
  playing: boolean
  /** Shown in place of the clip when neither its video nor its first frame can be loaded. */
  fallback?: ReactNode
  /** Drawn over the clip once there is a picture to draw over: tags, a caption. */
  children?: ReactNode
}

/**
 * A tool's sample clip, looping silently and filling the box it is put in
 * (which must be positioned). The clip's first frame shows as a still until
 * the video has a frame of its own, and stays under reduced motion. Give
 * this a key by tool, so a new tool gets a new video and the last tool's clip
 * can never show.
 */
export function ClipLoop({ kind, playing, fallback = null, children = null }: ClipLoopProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const preview = toolPreview(kind)
  const [hasPicture, setHasPicture] = useState(false)
  const [stillFailed, setStillFailed] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (!playing) {
      video.pause()
      return
    }
    if (prefersReducedMotion()) return
    if (video.currentTime > 0) video.currentTime = 0
    // Rejected when playback is stopped before it starts, or when the clip
    // cannot be played. Either way the still is what shows, so there is nothing to do.
    video.play().catch(() => {})
  }, [playing])

  return (
    <>
      {/* Under the video, which is see-through until it has a frame. Unlike the video's own poster, this one says when it has loaded. */}
      {stillFailed ? null : (
        <img
          src={preview.posterUrl}
          alt=""
          onLoad={() => setHasPicture(true)}
          onError={() => setStillFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {videoFailed ? null : (
        <video
          ref={videoRef}
          src={preview.url}
          poster={preview.posterUrl}
          muted
          loop
          playsInline
          preload="metadata"
          tabIndex={-1}
          aria-hidden
          onLoadedData={() => setHasPicture(true)}
          onError={() => setVideoFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {stillFailed && videoFailed ? fallback : null}
      {hasPicture ? children : null}
    </>
  )
}

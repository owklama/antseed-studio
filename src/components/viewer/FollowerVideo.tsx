import { useEffect, type CSSProperties, type RefObject } from 'react'

interface FollowerVideoProps {
  url: string
  followerRef: RefObject<HTMLVideoElement | null>
  /** Bring this video to the main one's moment and play state. */
  syncFollower: () => void
  className?: string
  style?: CSSProperties
}

/**
 * A second, silent copy of the clip showing the original footage beside the
 * result. It has no say in playback: it is kept on the main video's moment.
 */
export function FollowerVideo({ url, followerRef, syncFollower, className = '', style }: FollowerVideoProps) {
  // It starts at zero, paused. Catch it up as soon as it exists.
  useEffect(() => syncFollower(), [syncFollower])

  return (
    <video
      ref={followerRef}
      src={url}
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex={-1}
      onLoadedMetadata={() => syncFollower()}
      className={`pointer-events-none absolute inset-0 size-full object-contain ${className}`}
      style={style}
    />
  )
}

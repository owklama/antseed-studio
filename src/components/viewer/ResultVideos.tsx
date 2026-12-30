import { useRef } from 'react'
import { useStudio } from '../../studio/store'
import { nearKey, parseNear } from './results'
import { useResultSync } from './useResultSync'

/**
 * The videos of real edits, laid exactly over the main video inside the
 * "final" picture. There is one player for each result the playhead is in or
 * about to reach, not one for every edit in the project.
 *
 * They are silent: a result carries whatever sound the model made and none of
 * the original's, so the original's sound keeps playing from the main video
 * and music or speech does not cut out for the length of an edit.
 *
 * Which one is seen, and when, is `useResultSync`'s business; here they all
 * start clear.
 */
export function ResultVideos() {
  // A string, so this re-renders when a player has to be made or dropped and not as the playhead moves.
  const near = useStudio((s) => nearKey(s.layers, s.playhead))
  const boxRef = useRef<HTMLDivElement>(null)
  const sync = useResultSync(boxRef, near)

  return (
    <div ref={boxRef} className="pointer-events-none absolute inset-0" aria-hidden="true">
      {parseNear(near).map(({ id, url }) => (
        <video
          key={id}
          data-result={id}
          src={url}
          muted
          playsInline
          preload="auto"
          tabIndex={-1}
          // Black behind it: a result of another shape must cover the original, not sit inside it.
          className="absolute inset-0 size-full bg-black object-contain opacity-0"
          onLoadedData={sync}
          onCanPlay={sync}
          onSeeked={sync}
        />
      ))}
    </div>
  )
}

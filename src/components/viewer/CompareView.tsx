import { ChevronsLeftRight } from 'lucide-react'
import type { KeyboardEvent, PointerEvent, RefObject } from 'react'
import { useStudio } from '../../studio/store'
import { FollowerVideo } from './FollowerVideo'
import { PictureTag } from './PictureTag'

const KEY_STEP = 0.02

interface CompareViewProps {
  url: string
  /** The box the picture fills; the divider's position is measured against it. */
  pictureRef: RefObject<HTMLDivElement | null>
  followerRef: RefObject<HTMLVideoElement | null>
  syncFollower: () => void
}

/**
 * The original laid over the result up to a divider that can be dragged: a
 * second copy of the clip clipped to the left of the divider, the divider
 * itself, and a tag on each side.
 */
export function CompareView({ url, pictureRef, followerRef, syncFollower }: CompareViewProps) {
  const splitAt = useStudio((s) => s.splitAt)
  const setSplitAt = useStudio((s) => s.setSplitAt)

  function moveTo(event: PointerEvent<HTMLDivElement>) {
    const picture = pictureRef.current?.getBoundingClientRect()
    if (!picture || picture.width === 0) return
    setSplitAt((event.clientX - picture.left) / picture.width)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    let next: number
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = splitAt - KEY_STEP
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = splitAt + KEY_STEP
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = 1
    else return
    // Handled here, so the room's shortcuts leave the playhead alone.
    event.preventDefault()
    setSplitAt(next)
  }

  const percent = Math.round(splitAt * 100)

  return (
    <>
      <FollowerVideo
        url={url}
        followerRef={followerRef}
        syncFollower={syncFollower}
        style={{ clipPath: `inset(0 ${(1 - splitAt) * 100}% 0 0)` }}
      />

      <PictureTag version="input" className="top-3 left-3" />
      <PictureTag version="final" className="top-3 right-3" />

      <div
        role="slider"
        tabIndex={0}
        aria-label="Divider between input and final"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`Input covers ${percent}% of the picture`}
        className="absolute inset-y-0 flex w-8 -translate-x-1/2 cursor-ew-resize touch-none justify-center"
        style={{ left: `${splitAt * 100}%` }}
        // A click here is the end of a drag, not a press on the picture.
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          moveTo(event)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event)
        }}
        onKeyDown={onKeyDown}
      >
        {/* The faint dark ring keeps the white line and handle readable over bright footage. */}
        <span className="h-full w-0.5 bg-paper ring-1 ring-black/25" />
        <span className="absolute top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-paper text-on-paper ring-1 ring-black/25">
          <ChevronsLeftRight size={16} aria-hidden="true" />
        </span>
      </div>
    </>
  )
}

import { Play, Volume2 } from 'lucide-react'
import { useEffect, useRef, type CSSProperties } from 'react'
import { getTool } from '../../studio/catalog'
import { DEMO } from '../../studio/demo'
import { KIND_LOOK } from '../../studio/kinds'
import type { EditKind } from '../../studio/types'
import { PictureTag } from './PictureTag'
import { useReducedMotion } from './useReducedMotion'

// The preview dissolves into the stage at its right edge, toward the steps.
const FADE = 'linear-gradient(to right, #000 68%, transparent)'

interface FrameRowProps {
  frames: readonly string[]
  filter?: string
  className: string
}

/** Frames of the trailer side by side, as the timeline draws a film strip. */
function FrameRow({ frames, filter, className }: FrameRowProps) {
  return (
    <div className={`flex overflow-hidden ${className}`}>
      {frames.map((src) => (
        <img
          key={src}
          src={src}
          alt=""
          draggable={false}
          className="h-full min-w-0 flex-1 object-cover"
          style={filter ? { filter } : undefined}
        />
      ))}
    </div>
  )
}

interface StripProps {
  kind: EditKind
  /** The film-strip frames the edit lies over. */
  frames: readonly string[]
  outlined: boolean
  /** Its place along the row, as on the timeline. */
  style: CSSProperties
}

/** An edit as the timeline draws it: a white tab naming it, over frames wearing its look. */
function Strip({ kind, frames, outlined, style }: StripProps) {
  const Icon = KIND_LOOK[kind].icon
  return (
    <div className={outlined ? 'overflow-hidden rounded-strip ring-2 ring-seed' : 'overflow-hidden rounded-strip'} style={style}>
      <div className="flex h-4 items-center justify-center gap-1 bg-paper text-2xs leading-none font-semibold whitespace-nowrap text-on-paper">
        <Icon size={10} />
        {getTool(kind).label}
      </div>
      <FrameRow frames={frames} filter={KIND_LOOK[kind].placeholderFilter} className="h-7" />
    </div>
  )
}

/**
 * The left half of the walkthrough: the room in miniature, always showing the
 * example video (the Antseed trailer) so the three steps look the same whether
 * or not the user has a video of their own open. Each step adds to it: the
 * picture and film strip, then two edits laid over the strip, then the picture
 * divided between input and final. It is a drawing, not a control.
 */
export function WalkthroughPreview({ step }: { step: number }) {
  const still = useReducedMotion()
  const videoRef = useRef<HTMLVideoElement>(null)
  const playheadRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (still) {
      // If it was already playing when the setting changed, go back to the
      // poster. A video only shows its poster before its first play, so reload it.
      if (!video.paused || video.currentTime > 0) {
        video.pause()
        video.load()
      }
      if (playheadRef.current) playheadRef.current.style.left = '0%'
      return
    }
    // Browsers only start a video by themselves when it is silent; make sure of it before asking.
    video.muted = true
    // Refused autoplay leaves the poster up, which is a fine thing to look at.
    video.play().catch(() => {})

    // The playhead is moved by hand, frame by frame, so the walkthrough does not re-render as the trailer plays.
    let frame = requestAnimationFrame(function follow() {
      const line = playheadRef.current
      if (line) line.style.left = `${Math.min(1, video.currentTime / DEMO.duration) * 100}%`
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [still])

  const hasEdits = step >= 1
  const divided = step === 2
  const look = KIND_LOOK.relight.placeholderFilter

  return (
    <div
      aria-hidden="true"
      className="flex min-h-0 flex-col overflow-hidden rounded-[20px] border border-line-soft bg-well select-none"
      style={{ maskImage: FADE, WebkitMaskImage: FADE }}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
        <video
          ref={videoRef}
          src={DEMO.url}
          poster={DEMO.posterUrl}
          muted
          loop
          playsInline
          autoPlay={!still}
          preload="metadata"
          tabIndex={-1}
          className="absolute inset-0 size-full object-cover"
        />

        {divided ? (
          <>
            {/* Divided left of centre, so both sides show before the fade. The right of the line wears an edit's look. */}
            <span
              className="absolute inset-y-0 right-0 left-[42%]"
              style={{ backdropFilter: look, WebkitBackdropFilter: look }}
            />
            <span className="absolute inset-y-0 left-[42%] w-0.5 -translate-x-1/2 bg-paper" />
            <PictureTag version="input" className="top-3 right-[58%] mr-2.5" />
            <PictureTag version="final" className="top-3 left-[42%] ml-2.5" />
          </>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-col gap-1.5 p-3">
        {hasEdits ? (
          <>
            {/* Each strip sits over the film frames it is cut from: twelve frames, a twelfth of the width each. */}
            <Strip
              kind="camera"
              frames={DEMO.frames.slice(4, 7)}
              outlined={false}
              style={{ marginLeft: `${(4 / 12) * 100}%`, width: `${(3 / 12) * 100}%` }}
            />
            <Strip
              kind="relight"
              frames={DEMO.frames.slice(1, 5)}
              outlined={step === 1}
              style={{ marginLeft: `${(1 / 12) * 100}%`, width: `${(4 / 12) * 100}%` }}
            />
          </>
        ) : null}

        <div className="relative">
          <FrameRow frames={DEMO.frames} className="h-12 rounded-strip" />
          <span ref={playheadRef} className="absolute -inset-y-1 left-0 w-0.5 -translate-x-1/2 rounded-full bg-paper" />
        </div>

        <div className="mt-1.5 flex items-center gap-2 text-ink-3">
          <span className="flex size-8 items-center justify-center rounded-full bg-raised">
            <Play size={14} />
          </span>
          <span className="flex size-8 items-center justify-center rounded-full bg-raised">
            <Volume2 size={14} />
          </span>
          <span className="h-8 w-28 rounded-full bg-raised" />
          <span className="h-8 w-20 rounded-full bg-raised" />
        </div>
      </div>
    </div>
  )
}

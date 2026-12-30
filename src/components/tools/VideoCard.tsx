import { Video, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { assetBytes, type Asset } from '../../library'
import { formatClock } from '../../studio/format'
import { OPEN_CLIP_ERRORS, cancelOpening, openClipFile } from '../../studio/openClip'
import { useStudio } from '../../studio/store'
import { Button, IconButton } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Ant } from '../chrome/Ant'
import { MediaPicker } from '../create/MediaPicker'
import { PickerBeside } from '../create/PickerBeside'
import { frameAt } from './frames'
import { TOP_SURFACE } from './surfaces'
import { useFileDrop } from '../../ui/useFileDrop'

/**
 * The close button on the video's name bar: white like the name beside it, and
 * its hover is a wash of white because the stock one is darker than the bar.
 * Marked important to win over the icon button's own colours.
 */
const ON_BAR_BUTTON = 'text-ink! hover:bg-white/10!'

/**
 * The card at the top of the column: the room's name, and under it the place
 * to open a video, the video while it is read in, or the video being edited.
 */
export function VideoCard() {
  const clip = useStudio((s) => s.clip)
  // The demo is not the user's video: the card keeps inviting them to open their own.
  const isDemo = useStudio((s) => s.isDemo)
  const opening = useStudio((s) => s.opening)
  const hasWork = useStudio((s) => s.cuts.length > 0 || s.layers.length > 0)
  const closeClip = useStudio((s) => s.closeClip)

  const cardRef = useRef<HTMLElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [picking, setPicking] = useState(false)

  async function open(file: File) {
    setError(null)
    try {
      // The store's `opening` tracks the read from here on; only the outcome comes back.
      setError(await openClipFile(file))
    } catch {
      setError(OPEN_CLIP_ERRORS.unreadable)
    }
  }

  const { dragging, handlers: drop } = useFileDrop((files) => void open(files[0]))

  /** The library, to choose a video from or upload one into. */
  function pick() {
    setPicking(true)
  }

  async function openAsset(asset: Asset) {
    setPicking(false)
    let blob: Blob | null
    try {
      blob = await assetBytes(asset.id)
    } catch {
      return setError(OPEN_CLIP_ERRORS.unreadable)
    }
    if (!blob) return setError('That file is no longer in the library.')
    void open(new File([blob], asset.name, { type: asset.mime, lastModified: asset.createdAt }))
  }

  /** Removing a video with work on it throws that work away, so ask first. */
  function askRemove() {
    setError(null)
    if (hasWork) setConfirming(true)
    else closeClip()
  }

  function onConfirmed() {
    setConfirming(false)
    closeClip()
  }

  let body: ReactNode

  if (opening) {
    // Reading a video in wins over the one already open: it is about to replace it.
    body = (
      <VideoBlock image={opening.poster} waiting>
        <div className="min-w-0 flex-1 py-1">
          <p className="truncate text-sm font-medium" title={opening.name}>
            {opening.name}
          </p>
          <p className="tnum text-xs text-ink-3">
            {opening.duration === null ? 'Opening…' : formatClock(opening.duration)}
          </p>
        </div>
        <IconButton label="Cancel" size="sm" className={ON_BAR_BUTTON} onClick={cancelOpening}>
          <X size={16} aria-hidden />
        </IconButton>
      </VideoBlock>
    )
  } else if (clip && !isDemo) {
    body = (
      <VideoBlock image={frameAt(clip.thumbnails, clip.duration / 2, clip.duration)}>
        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={clip.name}>
          {clip.name}
        </p>
        <p className="tnum text-xs text-ink-3">
          <span className="sr-only">Length </span>
          {formatClock(clip.duration)}
        </p>
        <IconButton label="Remove video" size="sm" className={ON_BAR_BUTTON} onClick={askRemove}>
          <X size={16} aria-hidden />
        </IconButton>
      </VideoBlock>
    )
  } else {
    body = (
      <button
        type="button"
        onClick={pick}
        {...drop}
        // The same height as the video block that takes its place, so the card does not jump when a video opens.
        className={`flex h-[8.625rem] w-full flex-col items-center justify-center rounded-ctl border border-dashed px-3 text-center transition-colors ${
          dragging ? 'border-ink-2 bg-white/5' : 'border-line bg-bench/40 hover:bg-bench/70'
        }`}
      >
        <span className="mb-3 flex size-10 items-center justify-center rounded-full border border-line bg-raised">
          <Video size={18} aria-hidden />
        </span>
        <span className="text-sm leading-5 font-medium tracking-[0.1px]">Open a video to edit</span>
        <span className="text-sm leading-5 text-ink/30">Up to 10 minutes</span>
      </button>
    )
  }

  return (
    // 11px of padding inside the 1px edge: everything in the card sits 12px in from its outer edge.
    <section ref={cardRef} className={`rounded-card p-[11px] ${TOP_SURFACE}`}>
      <Lockup />
      {body}
      {error ? (
        <p role="alert" className="mt-2 px-1 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {picking ? (
        <PickerBeside anchor={cardRef} onClose={() => setPicking(false)}>
            <MediaPicker from="side" label="Open a video to edit" only="video" onPick={(asset) => void openAsset(asset)} onClose={() => setPicking(false)} />
        </PickerBeside>
      ) : null}

      {clip ? (
        <Dialog
          open={confirming}
          onClose={() => setConfirming(false)}
          title="Remove this video?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                Keep editing
              </Button>
              <Button variant="danger" onClick={onConfirmed}>
                Remove video
              </Button>
            </>
          }
        >
          <p>Your cuts and edits on this video are removed. Edits you already paid for are not refunded.</p>
        </Dialog>
      ) : null}
    </section>
  )
}

/*
  The title is drawn as SVG text so that both lines can be set to exactly the
  same width, whatever their letters, and share one fill that runs from white
  at the top of the first line to grey at the foot of the second. The numbers
  are in the SVG's own units, which are CSS pixels at its natural size.
*/
const TITLE_WIDTH = 214
const TITLE_HEIGHT = 46
const TITLE_LINES = [
  // Baseline, and a font size that gives capitals 20 and 23.5 units tall.
  { text: 'EDITING', baseline: 20, size: 29.3 },
  { text: 'ROOM', baseline: 45.5, size: 35 },
]
const TITLE_FILL = 'editing-room-title-fill'

/** Whose room this is, and what it is called, set as a centred title block. */
function Lockup() {
  return (
    <div className="flex flex-col items-center pt-3 pb-5 text-center">
      {/* The name in the title's own wide letters, small and spaced out, between two rules as wide as the title. */}
      <p className="flex h-5 items-center gap-2.5" style={{ width: TITLE_WIDTH }}>
        <span aria-hidden="true" className="h-px flex-1 bg-linear-to-r from-transparent to-white/25" />
        <span className="flex items-center gap-1.5 font-wide text-[0.8125rem] leading-5 tracking-[0.26em] text-[#c4c4c5] uppercase">
          <Ant className="size-[1.125rem] text-seed" />
          {/* The spacing after the last letter is taken back, so the word sits in the middle. */}
          <span className="-mr-[0.26em]">Antseed</span>
        </span>
        <span aria-hidden="true" className="h-px flex-1 bg-linear-to-l from-transparent to-white/25" />
      </p>
      <h2 className="mt-2.5" aria-label="Editing room">
        <svg
          viewBox={`0 0 ${TITLE_WIDTH} ${TITLE_HEIGHT}`}
          width={TITLE_WIDTH}
          height={TITLE_HEIGHT}
          aria-hidden="true"
          className="block overflow-visible"
        >
          <defs>
            <linearGradient id={TITLE_FILL} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={TITLE_HEIGHT}>
              <stop offset="0" stopColor="#fafafa" />
              <stop offset="0.43" stopColor="#d2d2d3" />
              <stop offset="0.5" stopColor="#bbbbbc" />
              <stop offset="0.9" stopColor="#9b9c9e" />
              {/* A last lift along the foot of the letters, like light catching an edge. */}
              <stop offset="1" stopColor="#c0c0c1" />
            </linearGradient>
          </defs>
          {TITLE_LINES.map((line) => (
            <text
              key={line.text}
              x="0"
              y={line.baseline}
              fontSize={line.size}
              // Stretch or squeeze the letters, not only the gaps, so each line fills the width.
              textLength={TITLE_WIDTH}
              lengthAdjust="spacingAndGlyphs"
              fill={`url(#${TITLE_FILL})`}
              className="font-wide"
            >
              {line.text}
            </text>
          ))}
        </svg>
      </h2>
    </div>
  )
}

interface VideoBlockProps {
  /** The frame to show. Null when there is none yet. */
  image: string | null
  /** Still being read in: with no frame to show yet, the block breathes to say it is working. */
  waiting?: boolean
  /** What the dark bar across the bottom holds. */
  children: ReactNode
}

/** A frame of the video with a dark bar across its bottom for its name and controls. */
function VideoBlock({ image, waiting = false, children }: VideoBlockProps) {
  return (
    <div className="relative h-[8.625rem] overflow-hidden rounded-ctl bg-bench">
      {image ? (
        <img src={image} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <div className={`absolute inset-0 bg-raised ${waiting ? 'motion-safe:animate-pulse' : ''}`} />
      )}
      {/* Grey, not black, and nearly solid: the bar reads the same over a dark frame and a bright one. */}
      <div className="absolute inset-x-1 bottom-1 flex min-h-10 items-center gap-2.5 rounded-strip bg-hover/90 pr-1 pl-3 backdrop-blur-md">
        {children}
      </div>
    </div>
  )
}

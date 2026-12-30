import { useRef, type CSSProperties } from 'react'
import { getTool } from '../../studio/catalog'
import { KIND_LOOK } from '../../studio/kinds'
import { useStudio } from '../../studio/store'
import { useLive } from '../../live'
import { activeKindsAt, lookFilterAt, parseKinds, parseWorking, sampleLookAt, workingLinesAt } from './look'
import { CompareView } from './CompareView'
import { DemoPill } from './DemoPill'
import { FollowerVideo } from './FollowerVideo'
import { GLASS } from './glass'
import { MaskLayer } from './MaskLayer'
import { PictureTag } from './PictureTag'
import { ResultVideos } from './ResultVideos'
import { STAGE_INSET } from './stageInset'
import { usePlaybackSync } from './usePlaybackSync'
import { ViewSwitch } from './ViewSwitch'

// The stage under 20rem tall (a laptop window with a full timeline): see `frameStyle` in `Picture`.
const SHORT_FRAME = '[@container_(max-height:20rem)]:w-(--frame-short) [@container_(max-height:20rem)]:flex-row-reverse'
const SHORT_HALF = '[@container_(max-height:20rem)]:w-[calc(50%-1px)]'

const PILL = 'inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap'

/**
 * A pill per edit shown at the playhead, at the bottom-left of the picture. A
 * leaf, so the playhead's movement re-renders only this. On a wide picture the
 * pills share the view switch's row and stay left of it; on a narrow one they
 * sit above that row, as icons.
 */
function ActiveEdits() {
  const kinds = useStudio((s) => activeKindsAt(s.layers, s.playhead))
  // Said only where a sample edit's stand-in look is on the picture. A real edit's video needs no such note.
  const sampleLook = useStudio((s) => sampleLookAt(s.layers, s.playhead))
  if (kinds === '') return null

  return (
    <ul
      className="pointer-events-none absolute bottom-14 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 @min-[48rem]:bottom-5 @min-[48rem]:flex-wrap @min-[48rem]:max-w-[calc(50%-11rem)]"
      aria-label="Edits at the playhead"
    >
      {parseKinds(kinds).map((kind, index) => {
        const Icon = KIND_LOOK[kind].icon
        return (
          // Two edits of one kind can overlap, so the kind alone is not a key.
          // On a narrow picture a pill is its icon alone, named on hover, so three edits still fit one row.
          <li key={`${index}-${kind}`} title={getTool(kind).label} className={`${PILL} bg-paper text-on-paper`}>
            <Icon size={12} aria-hidden="true" />
            <span className="sr-only @min-[48rem]:not-sr-only">{getTool(kind).label}</span>
          </li>
        )
      })}
      {sampleLook ? <li className={`${PILL} bg-black/65 text-ink-2`}>Placeholder look</li> : null}
    </ul>
  )
}

/**
 * "Relight, Making the video" at the top of the picture, for each edit under
 * the playhead that is still being made. The picture under it is the original
 * (or what was already there): an edit that is not finished has no look to
 * show, and a real one is never given a made-up one.
 */
function WorkingStatus({ top }: { top: string }) {
  const lines = useStudio((s) => workingLinesAt(s.layers, s.playhead))
  if (lines === '') return null

  return (
    <div className={`pointer-events-none absolute inset-x-3 flex flex-col items-center gap-1.5 ${top}`}>
      {parseWorking(lines).map((line, index) => (
        <p
          key={index}
          className={`tnum flex h-8 max-w-full items-center gap-2 rounded-full pr-3.5 pl-2.5 font-medium text-ink ${GLASS}`}
        >
          {line.busy ? (
            <span
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/25 border-t-ink motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            // Waiting on the user, not working: a still mark where the spinner would be.
            <span className="mx-1 size-2 shrink-0 rounded-full bg-ink-3" aria-hidden="true" />
          )}
          <span className="shrink-0">{line.tool}</span>
          <span className="truncate text-ink-2">{line.status}</span>
        </p>
      ))}
    </div>
  )
}

interface PictureProps {
  /** Open a chosen file in place of the demo. Only the demo offers this from the picture. */
  onUpload: (file: File | undefined) => void
  /** Why the last file did not open, in words for the user. */
  openError: string | null
}

/** The clip on screen, with the look of the edits at the playhead. Mounted once per clip. */
export function Picture({ onUpload, openError }: PictureProps) {
  const isDemo = useStudio((s) => s.isDemo)
  const url = useStudio((s) => s.clip?.url ?? '')
  const width = useStudio((s) => s.clip?.width ?? 0)
  const height = useStudio((s) => s.clip?.height ?? 0)
  const compare = useStudio((s) => s.compare)
  // A string, so this re-renders when the look changes and not as the playhead moves.
  const filter = useStudio((s) => lookFilterAt(s.layers, s.playhead))
  const togglePlay = useStudio((s) => s.togglePlay)
  // The prompt tool paints a mask on the picture. While it is open the stage shows one picture, the
  // original, whatever view is chosen; the chosen view is kept and comes back when the tool closes.
  // A real edit takes no painted area yet, so with a wallet connected there is nothing to paint.
  const live = useLive((s) => s.mode === 'live')
  const painting = useStudio((s) => s.activeTool === 'prompt') && !live

  const pictureRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLVideoElement>(null)
  const followerRef = useRef<HTMLVideoElement>(null)
  const { mainEvents, syncFollower } = usePlaybackSync(mainRef, followerRef)

  const ratio = width > 0 && height > 0 ? width / height : 16 / 9
  const view = painting ? 'paint' : compare
  const stacked = view === 'split'
  // The widest the frame can be and still fit: one picture tall, or two with
  // the 2px gap between them when the original is stacked under the result.
  const frameWidth = stacked ? `min(100cqw, (100cqh - 2px) * ${ratio / 2})` : `min(100cqw, 100cqh * ${ratio})`
  // On a short stage two pictures one above the other would each be a thumbnail,
  // so there they sit side by side, the original on the left as in the divider view.
  const frameStyle = { '--frame': frameWidth, ...(stacked ? { '--frame-short': `min(100cqw, 100cqh * ${ratio * 2} + 2px)` } : null) } as CSSProperties

  return (
    <div className="relative min-h-0 flex-1">
      {/* A size container, so the frame can be sized against both its width and its height. */}
      <div className={STAGE_INSET} style={{ containerType: 'size' }}>
        {/* Overlays are placed against the frame, so they sit on the picture and not on the empty stage. */}
        <div
          className={`@container relative flex w-(--frame) flex-col gap-0.5 overflow-hidden rounded-[20px] select-none ${stacked ? SHORT_FRAME : ''}`}
          style={frameStyle}
          onClick={togglePlay}
        >
          {/* The result. This video is the one the store drives; it stays mounted in every view. */}
          <div ref={pictureRef} className={`relative w-full bg-black ${stacked ? SHORT_HALF : ''}`} style={{ aspectRatio: ratio }}>
            <video
              ref={mainRef}
              src={url}
              playsInline
              preload="auto"
              className="absolute inset-0 size-full object-contain"
              style={{ filter: painting || filter === '' ? undefined : filter }}
              {...mainEvents}
            />
            {/* Over the main video and under the original's side of the divider: where a real edit covers the
                playhead, its video is the result. */}
            {painting ? null : <ResultVideos />}
            {view === 'compare' ? (
              <CompareView url={url} pictureRef={pictureRef} followerRef={followerRef} syncFollower={syncFollower} />
            ) : null}
            {stacked ? <PictureTag version="final" className="top-3 right-3" /> : null}
            {painting ? <MaskLayer /> : null}
          </div>

          {stacked ? (
            <div className={`relative w-full bg-black ${SHORT_HALF}`} style={{ aspectRatio: ratio }}>
              <FollowerVideo url={url} followerRef={followerRef} syncFollower={syncFollower} />
              <PictureTag version="input" className="top-3 right-3" />
            </div>
          ) : null}

          {/* While painting, the picture is kept clear: what floats over it describes the result, not the original. */}
          {painting ? null : (
            <>
              {/* Under the row of the Input and Final tags wherever one of them would be in its way. */}
              <WorkingStatus top={stacked ? 'top-10' : view === 'compare' ? 'top-10 @min-[40rem]:top-3' : 'top-3'} />
              <ActiveEdits />
              {isDemo ? <DemoPill onUpload={onUpload} /> : <ViewSwitch />}
            </>
          )}
          {isDemo && openError ? (
            // Sits just above the pill the file was chosen from.
            <p
              role="alert"
              className="absolute bottom-15 left-1/2 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-ctl bg-black/70 px-3 py-2 text-center font-medium text-danger backdrop-blur-md"
              onClick={(event) => event.stopPropagation()}
            >
              {openError}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

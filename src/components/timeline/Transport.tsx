import { Pause, Play, Scissors, ZoomIn, ZoomOut } from 'lucide-react'
import { MAX_ZOOM, MIN_ZOOM, useStudio } from '../../studio/store'
import { IconButton } from '../../ui/Button'
import { FullscreenButton } from './FullscreenButton'
import { TRANSPORT_HEIGHT, TRANSPORT_PAD_BOTTOM, TRANSPORT_PAD_TOP } from './geometry'
import { PlayheadReadout } from './Playhead'
import { VolumeControl } from './VolumeControl'

/** Each press of a zoom button multiplies or divides the scale by this. */
const ZOOM_STEP = 1.5

/*
  The slider is drawn by hand so it is the same thin line and white disc in
  every browser. WebKit does not centre a thumb on a styled track, hence the
  negative margin: half the thumb (14px) less half the track (2px).
*/
const SLIDER =
  'h-4 w-20 cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed disabled:opacity-40 ' +
  '[&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-line ' +
  '[&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-paper ' +
  '[&::-moz-range-track]:h-0.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-line ' +
  '[&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-paper'

/** Play, sound and the time on the left, cutting in the middle, zoom and full screen on the right. */
export function Transport() {
  const hasClip = useStudio((s) => s.clip !== null)
  const duration = useStudio((s) => s.clip?.duration ?? 0)
  const playing = useStudio((s) => s.playing)
  const zoom = useStudio((s) => s.zoom)
  const togglePlay = useStudio((s) => s.togglePlay)
  const cutAtPlayhead = useStudio((s) => s.cutAtPlayhead)
  const setZoom = useStudio((s) => s.setZoom)

  return (
    // Three columns with equal sides, so the cut button sits in the centre of the stage, not of the space left over.
    <div
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4"
      style={{ height: TRANSPORT_HEIGHT, paddingTop: TRANSPORT_PAD_TOP, paddingBottom: TRANSPORT_PAD_BOTTOM }}
    >
      <div className="flex items-center gap-2">
        <IconButton
          label={playing ? 'Pause' : 'Play'}
          shape="round"
          tone="filled"
          onClick={togglePlay}
          disabled={!hasClip}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />
          ) : (
            // Nudged right: a triangle's weight sits left of its box.
            <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" className="translate-x-px" />
          )}
        </IconButton>
        <VolumeControl />
        <PlayheadReadout duration={duration} />
      </div>

      <button
        type="button"
        // Written out, not the shared Button: every control in this row sits on the well colour, which it has no variant for.
        className="inline-flex h-9 items-center justify-center gap-2 rounded-full bg-well px-3 text-sm font-semibold whitespace-nowrap text-ink transition-colors enabled:hover:bg-raised disabled:opacity-40"
        onClick={cutAtPlayhead}
        disabled={!hasClip}
      >
        <Scissors size={18} aria-hidden="true" />
        Cut here
      </button>

      <div className="flex items-center justify-end gap-2">
        {/* 2px of padding seats the 32px buttons evenly inside the 36px pill; with the slider it comes to 156px. */}
        <div className="flex h-9 items-center gap-1 rounded-full bg-well px-0.5">
          <IconButton
            label="Zoom out"
            size="sm"
            shape="round"
            // A button that can do nothing more should not light up under the pointer.
            className="disabled:bg-transparent!"
            onClick={() => setZoom(zoom / ZOOM_STEP)}
            disabled={!hasClip || zoom <= MIN_ZOOM}
          >
            <ZoomOut size={16} aria-hidden="true" />
          </IconButton>
          <input
            type="range"
            aria-label="Zoom"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.1}
            value={zoom}
            disabled={!hasClip}
            onChange={(event) => setZoom(Number(event.target.value))}
            // Double-click is the quick way back to the whole clip.
            onDoubleClick={() => setZoom(1)}
            className={SLIDER}
          />
          <IconButton
            label="Zoom in"
            size="sm"
            shape="round"
            className="disabled:bg-transparent!"
            onClick={() => setZoom(zoom * ZOOM_STEP)}
            disabled={!hasClip || zoom >= MAX_ZOOM}
          >
            <ZoomIn size={16} aria-hidden="true" />
          </IconButton>
        </div>
        <FullscreenButton />
      </div>
    </div>
  )
}

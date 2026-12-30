import { Volume1, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStudio } from '../../studio/store'
import { IconButton } from '../../ui/Button'
import { CONTROL_HEIGHT } from './geometry'
import { audibleLevel, muteLabel, volumeIcon, volumePercent } from './volume'

const ICONS = { off: VolumeX, low: Volume1, high: Volume2 }

/** The pill that rises from the button, button included. */
const PILL_WIDTH = CONTROL_HEIGHT
const PILL_HEIGHT = 136
const BUTTON = CONTROL_HEIGHT
const SLIDER_LENGTH = 84
const SLIDER_THICKNESS = 16
const THUMB = 14

const THUMB_STYLE =
  '[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-paper ' +
  '[&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-paper ' +
  '[&::-moz-range-track]:bg-transparent'

/**
 * The speaker button mutes; hovering or focusing it raises a tall pill with a
 * vertical slider. The pill grows out of the button itself, so the pointer
 * never crosses a gap on its way up to the slider.
 */
export function VolumeControl() {
  const volume = useStudio((s) => s.volume)
  const muted = useStudio((s) => s.muted)
  const setVolume = useStudio((s) => s.setVolume)
  const toggleMuted = useStudio((s) => s.toggleMuted)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // A drag on the slider can stray outside the pill; it must not close under the pointer.
  const dragging = useRef(false)

  // Escape closes the pill wherever the focus is, since hovering opens it too. Caught on the
  // way down so that this one press closes the pill and does nothing else in the room.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  const level = audibleLevel(volume, muted)
  const Icon = ICONS[volumeIcon(level)]

  // The slider is a horizontal input turned a quarter turn, which every browser
  // draws and drives the same way. These place its middle in the pill above the button.
  const middleX = (PILL_WIDTH - 2) / 2
  const middleY = (PILL_HEIGHT - 2 - BUTTON) / 2

  return (
    <div
      ref={root}
      className="relative size-9"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => {
        if (!dragging.current) setOpen(false)
      }}
      onFocus={(event) => {
        // Keyboard focus only: a mouse click also focuses the button, and that must not pin the pill open.
        if (event.target.matches(':focus-visible')) setOpen(true)
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <IconButton label={muteLabel(level)} shape="round" tone="filled" className="relative z-[51]" onClick={toggleMuted}>
        <Icon size={18} aria-hidden="true" />
      </IconButton>
      <div
        // Hidden, not removed: an unseen slider takes neither the pointer nor the Tab key.
        className={`absolute bottom-0 left-0 z-50 rounded-full border border-line bg-well transition-opacity ${
          open ? 'opacity-100' : 'invisible opacity-0'
        }`}
        style={{ width: PILL_WIDTH, height: PILL_HEIGHT }}
      >
        <div
          className="absolute -rotate-90"
          style={{
            width: SLIDER_LENGTH,
            height: SLIDER_THICKNESS,
            left: middleX - SLIDER_LENGTH / 2,
            top: middleY - SLIDER_THICKNESS / 2,
          }}
        >
          <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-line" />
          <div
            // Ends under the middle of the thumb, which travels the length less its own width.
            className="absolute top-1/2 left-0 h-0.5 -translate-y-1/2 rounded-full bg-paper"
            style={{ width: `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${level})` }}
          />
          <input
            type="range"
            aria-label="Volume"
            aria-orientation="vertical"
            aria-valuetext={volumePercent(level)}
            min={0}
            max={1}
            step={0.01}
            value={level}
            onChange={(event) => setVolume(Number(event.target.value))}
            onPointerDown={() => {
              dragging.current = true
              const release = () => {
                dragging.current = false
                window.removeEventListener('pointerup', release)
                window.removeEventListener('pointercancel', release)
                if (root.current && !root.current.matches(':hover')) setOpen(false)
              }
              window.addEventListener('pointerup', release)
              window.addEventListener('pointercancel', release)
            }}
            className={`absolute inset-0 m-0 size-full cursor-pointer appearance-none bg-transparent ${THUMB_STYLE}`}
          />
        </div>
      </div>
    </div>
  )
}

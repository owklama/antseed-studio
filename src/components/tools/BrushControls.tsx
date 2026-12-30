import { useId } from 'react'
import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE, useStudio } from '../../studio/store'
import type { Brush } from '../../studio/types'
import { Segments } from './Segments'

const BRUSH_MODES: readonly { value: Brush['mode']; label: string }[] = [
  { value: 'paint', label: 'Brush' },
  { value: 'erase', label: 'Eraser' },
]

/**
 * The controls for painting over the picture what an edit may change. The
 * painting itself happens on the video; this is the brush, its size, and the
 * way back to a clean picture.
 */
export function BrushControls() {
  const mode = useStudio((s) => s.brush.mode)
  const size = useStudio((s) => s.brush.size)
  const painted = useStudio((s) => s.mask.length > 0)
  const setBrush = useStudio((s) => s.setBrush)
  const clearMask = useStudio((s) => s.clearMask)
  const sizeId = useId()

  const percent = Math.round(size * 100)
  const filled = ((size - MIN_BRUSH_SIZE) / (MAX_BRUSH_SIZE - MIN_BRUSH_SIZE)) * 100

  return (
    <section aria-label="Brush" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Segments
          label="Tool"
          value={mode}
          options={BRUSH_MODES}
          onChange={(next) => setBrush({ mode: next })}
          className="flex-1"
        />
        <button
          type="button"
          disabled={!painted}
          onClick={clearMask}
          className="h-8 rounded-strip bg-white/5 px-3 text-xs leading-4 font-medium transition-colors hover:bg-white/8 disabled:opacity-40 disabled:hover:bg-white/5"
        >
          Reset
        </button>
      </div>

      {/* One bar: its fill is the value. The real slider lies invisibly over it, so the keyboard and the pointer both work it. */}
      <div className="relative h-8 overflow-hidden rounded-strip bg-white/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-seed">
        <div className="absolute inset-y-0 left-0 bg-white/10" style={{ width: `${filled}%` }} />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-3 text-xs leading-4 font-medium">
          <label htmlFor={sizeId}>Brush size</label>
          <span className="tnum text-ink/50" aria-hidden>
            {percent}%
          </span>
        </div>
        <input
          id={sizeId}
          type="range"
          min={MIN_BRUSH_SIZE}
          max={MAX_BRUSH_SIZE}
          step={0.01}
          value={size}
          aria-valuetext={`${percent}% of the picture's width`}
          onChange={(event) => setBrush({ size: Number(event.target.value) })}
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
        />
      </div>

      <p className="px-1 text-xs leading-4 text-ink/50">
        Paint on the video to mark what may change. Leave it clean to change the whole frame.
      </p>
    </section>
  )
}

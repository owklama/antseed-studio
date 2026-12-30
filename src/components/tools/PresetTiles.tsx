import type { CSSProperties } from 'react'
import type { ToolPreset } from '../../studio/catalog'
import type { EditKind } from '../../studio/types'
import { MOVE_KEYFRAMES, frameHint, moveAnimationName } from './hints'

/**
 * A move plays while its tile is pointed at, has keyboard focus, or is the
 * chosen one, and only for people who have not asked for less motion. The
 * animation's name comes from the tile through a CSS variable, so one set of
 * classes serves every move.
 */
const PLAY =
  'motion-safe:group-hover:animate-[var(--move)_2.4s_ease-in-out_infinite_alternate] ' +
  'motion-safe:group-has-[:focus-visible]:animate-[var(--move)_2.4s_ease-in-out_infinite_alternate] ' +
  'motion-safe:group-has-[:checked]:animate-[var(--move)_2.4s_ease-in-out_infinite_alternate]'

interface PresetTilesProps {
  kind: EditKind
  /** Names the group for screen readers: "Camera move". */
  legend: string
  presets: readonly ToolPreset[]
  presetId: string | null
  /** Null when the chosen tile is pressed again, which lets go of it. */
  onChange: (id: string | null) => void
  /** The person's own frame at the selected seconds. Null while there is none. */
  frame: string | null
}

/**
 * The presets of the camera and angle tools as square pictures to pick from.
 * Each shows the person's own frame posed, or moved, to hint at what the
 * preset does: a stand-in drawn with CSS, not a result.
 */
export function PresetTiles({ kind, legend, presets, presetId, onChange, frame }: PresetTilesProps) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      {/* The moves' keyframes, here because this is the only place that plays them. */}
      {kind === 'camera' ? <style>{MOVE_KEYFRAMES}</style> : null}
      <div className="grid grid-cols-2 gap-2">
        {presets.map((preset) => {
          const hint = frameHint(kind, preset.id)
          const chosen = preset.id === presetId
          const pose: CSSProperties & { '--move'?: string } = {
            transform: hint?.rest,
            '--move': hint?.to ? moveAnimationName(preset.id) : undefined,
          }
          return (
            <label
              key={preset.id}
              className="group relative block aspect-square cursor-pointer overflow-hidden rounded-ctl bg-raised has-[:checked]:ring-2 has-[:checked]:ring-seed has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-seed"
            >
              <input
                type="radio"
                name={`${kind}-preset`}
                checked={chosen}
                onChange={() => onChange(preset.id)}
                // A radio cannot be unchecked by itself. Pressing the chosen one again lets go of it,
                // for an edit that is described in words instead.
                onClick={() => {
                  if (chosen) onChange(null)
                }}
                className="sr-only"
              />
              {frame ? (
                <img
                  src={frame}
                  alt=""
                  className={`size-full object-cover ${hint?.to ? PLAY : ''}`}
                  style={pose}
                />
              ) : null}
              {hint?.shoulder ? (
                // Someone's shoulder, out of focus, in the near corner.
                <span className="absolute -bottom-[18%] -left-[14%] size-[62%] rounded-full bg-black/85 blur-md" />
              ) : null}
              <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent px-2 pt-8 pb-2 text-center text-sm leading-5 font-medium">
                {preset.label}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

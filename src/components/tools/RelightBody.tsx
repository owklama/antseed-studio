import type { ToolPreset } from '../../studio/catalog'
import type { RelightMode } from './composerLogic'
import { lightRecipe } from './hints'
import { FIXED_LIGHTS, fixedLightAt, type Light } from './lightDirection'
import { LightStage } from './LightStage'
import { PromptCard } from './PromptCard'
import { ReferenceZone } from './ReferenceZone'
import { Segments } from './Segments'
import type { References } from './useReferences'

const MODES: readonly { value: RelightMode; label: string }[] = [
  { value: 'presets', label: 'Presets' },
  { value: 'custom', label: 'Custom' },
  { value: 'prompt', label: 'Prompt' },
]

interface RelightBodyProps {
  mode: RelightMode
  onMode: (mode: RelightMode) => void
  presets: readonly ToolPreset[]
  presetId: string | null
  onPreset: (id: string) => void
  light: Light
  onLight: (light: Light) => void
  prompt: string
  onPrompt: (prompt: string) => void
  promptHint: string
  /** The picture to take the light from. Left out when the model takes words only, and the zone is not shown. */
  references?: References
  /** The person's own frame at the selected seconds, for the hints. Null while there is none. */
  frame: string | null
}

/**
 * The three ways to say what light to make: pick one of a few, put a light
 * where it should come from, or describe it. Only the one showing is sent.
 */
export function RelightBody(props: RelightBodyProps) {
  const { mode, frame } = props
  return (
    <div className="flex flex-col gap-2">
      <Segments label="How to set the light" value={mode} options={MODES} onChange={props.onMode} />

      {mode === 'presets' ? (
        <fieldset>
          <legend className="sr-only">Light preset</legend>
          <div className="grid grid-cols-2 gap-2">
            {props.presets.map((preset) => (
              <LightTile
                key={preset.id}
                preset={preset}
                frame={frame}
                chosen={preset.id === props.presetId}
                onChoose={() => props.onPreset(preset.id)}
              />
            ))}
          </div>
        </fieldset>
      ) : null}

      {mode === 'custom' ? (
        <>
          <p className="px-1 pt-1 text-xs leading-4 font-medium text-ink/50">Quick select</p>
          <div className="grid grid-cols-3 gap-1">
            {FIXED_LIGHTS.map((fixed) => {
              const on = fixedLightAt(props.light) === fixed.id
              return (
                <button
                  key={fixed.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => props.onLight(fixed.light)}
                  className={`h-8 rounded-strip text-sm leading-4 font-medium transition-colors ${
                    on ? 'bg-seed/15 text-seed inset-ring inset-ring-seed/40' : 'bg-white/8 hover:bg-white/14'
                  }`}
                >
                  {fixed.label}
                </button>
              )
            })}
          </div>
          <LightStage light={props.light} onChange={props.onLight} frame={frame} />
        </>
      ) : null}

      {mode === 'prompt' ? (
        <>
          {props.references ? (
            <ReferenceZone
              kind="relight"
              title="Add light reference"
              line="One picture to take the light from, optional"
              references={props.references}
              compact
            />
          ) : null}
          <PromptCard
            label="Describe the light"
            value={props.prompt}
            onChange={props.onPrompt}
            placeholder={props.promptHint}
          />
        </>
      ) : null}
    </div>
  )
}

interface LightTileProps {
  preset: ToolPreset
  frame: string | null
  chosen: boolean
  onChoose: () => void
}

/** One light to pick: the person's frame with that light put on it by CSS, and its name underneath. */
function LightTile({ preset, frame, chosen, onChoose }: LightTileProps) {
  const recipe = lightRecipe(preset.id)
  return (
    <label className="group block cursor-pointer">
      <input type="radio" name="relight-preset" checked={chosen} onChange={onChoose} className="sr-only" />
      <span className="relative block h-21 overflow-hidden rounded-ctl bg-raised group-has-[:checked]:ring-2 group-has-[:checked]:ring-seed group-has-[:focus-visible]:outline-2 group-has-[:focus-visible]:outline-offset-2 group-has-[:focus-visible]:outline-seed">
        {frame ? (
          <img src={frame} alt="" className="size-full object-cover" style={{ filter: recipe?.filter }} />
        ) : null}
        {recipe ? (
          <span className="absolute inset-0" style={{ background: recipe.wash, mixBlendMode: recipe.blend }} />
        ) : null}
      </span>
      <span className="mt-1.5 block text-center text-xs leading-4 font-medium text-ink/50 group-has-[:checked]:text-ink">
        {preset.label}
      </span>
    </label>
  )
}

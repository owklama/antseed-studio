import { describe, expect, it } from 'vitest'
import { getTool } from '../../studio/catalog'
import { MOVE_KEYFRAMES, frameHint, lightRecipe, moveAnimationName } from './hints'

describe('lightRecipe', () => {
  it('has a light for every relight preset in the catalog', () => {
    for (const preset of getTool('relight').presets) {
      const recipe = lightRecipe(preset.id)
      expect(recipe, preset.id).not.toBeNull()
      expect(recipe?.filter).not.toBe('')
      expect(recipe?.wash).toContain('gradient')
    }
  })

  it('gives each preset a different light', () => {
    const filters = getTool('relight').presets.map((preset) => lightRecipe(preset.id)?.filter)
    expect(new Set(filters).size).toBe(filters.length)
  })

  it('has none for a preset it does not know', () => {
    expect(lightRecipe('candlelight')).toBeNull()
  })
})

describe('frameHint', () => {
  it('has a move, with keyframes, for every camera preset in the catalog', () => {
    for (const preset of getTool('camera').presets) {
      const hint = frameHint('camera', preset.id)
      expect(hint, preset.id).not.toBeNull()
      expect(hint?.to, preset.id).toBeDefined()
      expect(hint?.to).not.toBe(hint?.rest)
      expect(MOVE_KEYFRAMES).toContain(`@keyframes ${moveAnimationName(preset.id)}{`)
    }
  })

  it('has a still pose for every angle preset in the catalog', () => {
    for (const preset of getTool('angle').presets) {
      const hint = frameHint('angle', preset.id)
      expect(hint, preset.id).not.toBeNull()
      expect(hint?.to).toBeUndefined()
    }
    expect(frameHint('angle', 'over-shoulder')?.shoulder).toBe(true)
  })

  it('has none for other tools or unknown presets', () => {
    expect(frameHint('relight', 'golden-hour')).toBeNull()
    expect(frameHint('camera', 'whip-pan')).toBeNull()
  })
})

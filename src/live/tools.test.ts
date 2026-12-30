import { describe, expect, it } from 'vitest'
import { TOOLS } from '../studio/catalog'
import type { EditKind } from '../studio/types'
import { PROMPT_OFFER_ID, TEST_OFFERS, UPSCALE_OFFER_ID } from './testOffers.ts'
import { EXTEND_LEAD, LIVE_TOOLS, SWAP_LEAD, buildPrompt, needsReference, offersForTool, takesNoPrompt, toolAvailability } from './tools.ts'

const ALL: EditKind[] = ['prompt', 'swap-person', 'location', 'relight', 'camera', 'angle', 'upscale', 'extend']

describe('which tools are live', () => {
  it('allows every tool', () => {
    expect(Object.keys(LIVE_TOOLS).sort()).toEqual([...ALL].sort())
  })

  it('gives an allowed tool the prompt offers a browser can use: reachable, video only, not failing', () => {
    for (const kind of ['prompt', 'relight', 'location', 'camera', 'angle'] as const) {
      const state = toolAvailability(kind, TEST_OFFERS)
      expect(state.available).toBe(true)
      expect(offersForTool(kind, TEST_OFFERS).map((o) => o.id)).toEqual([PROMPT_OFFER_ID])
    }
  })

  it('never uses an extend model, an upscaler, an unreachable seller or a failing one for a prompt edit', () => {
    const used = offersForTool('prompt', TEST_OFFERS)
    expect(used.every((o) => o.kind === 'prompt' && o.reachable && o.health !== 'failing' && o.blocked === null)).toBe(true)
    expect(TEST_OFFERS.length).toBeGreaterThan(used.length)
  })

  it('gives upscale the upscaler alone: an offer that takes no prompt and is named for it', () => {
    expect(offersForTool('upscale', TEST_OFFERS).map((o) => o.id)).toEqual([UPSCALE_OFFER_ID])
    const renamed = TEST_OFFERS.map((o) => (o.id === UPSCALE_OFFER_ID ? { ...o, service: 'example-frame-interpolation' } : o))
    expect(toolAvailability('upscale', renamed)).toMatchObject({ available: false, reason: 'no-offer' })
  })

  it('says a tool is not connected yet, by its own name, whatever the network offers', () => {
    for (const kind of ALL.filter((k) => !LIVE_TOOLS[k])) {
      const state = toolAvailability(kind, TEST_OFFERS)
      expect(state).toMatchObject({ available: false, reason: 'not-wired' })
      if (!state.available) expect(state.text).toContain('is not connected to the network yet')
    }
  })

  it('says no seller is offering a model when the allowed tool has no offer', () => {
    expect(toolAvailability('relight', [])).toMatchObject({ available: false, reason: 'no-offer' })
    expect(toolAvailability('relight', TEST_OFFERS.filter((o) => o.id !== PROMPT_OFFER_ID))).toMatchObject({ available: false, reason: 'no-offer' })
  })
})

describe('the prompt a real edit sends', () => {
  const goldenHour = TOOLS.find((t) => t.kind === 'relight')!.presets.find((p) => p.id === 'golden-hour')!.prompt

  it('is the trimmed text for a prompt edit', () => {
    expect(buildPrompt('prompt', null, '  make it snow  ')).toBe('make it snow')
    expect(buildPrompt('prompt', null, '   ')).toBe('')
  })

  it('is the preset sentence from the catalog, then the user text, for relight', () => {
    expect(buildPrompt('relight', 'golden-hour', '')).toBe(goldenHour)
    expect(buildPrompt('relight', 'golden-hour', ' Keep the faces bright. ')).toBe(`${goldenHour} Keep the faces bright.`)
    expect(buildPrompt('relight', null, 'Candle light only.')).toBe('Candle light only.')
    expect(buildPrompt('relight', 'no-such-preset', 'Candle light only.')).toBe('Candle light only.')
  })

  it('does not send the preset sentence twice when the box already starts with it', () => {
    expect(buildPrompt('relight', 'golden-hour', `${goldenHour} Warmer.`)).toBe(`${goldenHour} Warmer.`)
  })

  it('is a camera preset sentence, then the user text, for camera and angle', () => {
    const pushIn = TOOLS.find((t) => t.kind === 'camera')!.presets.find((p) => p.id === 'push-in')!.prompt
    const low = TOOLS.find((t) => t.kind === 'angle')!.presets.find((p) => p.id === 'low')!.prompt
    expect(buildPrompt('camera', 'push-in', '')).toBe(pushIn)
    expect(buildPrompt('camera', 'push-in', 'End on her hands.')).toBe(`${pushIn} End on her hands.`)
    expect(buildPrompt('angle', 'low', '')).toBe(low)
    expect(buildPrompt('angle', null, '')).toBe('')
  })

  it('is always empty for upscale, which takes no words', () => {
    expect(takesNoPrompt('upscale')).toBe(true)
    expect(takesNoPrompt('prompt')).toBe(false)
    expect(takesNoPrompt('extend')).toBe(false)
    expect(buildPrompt('upscale', null, 'sharper please')).toBe('')
  })

  it('is the user text for location, which has no presets, and empty when there is none', () => {
    expect(buildPrompt('location', null, 'A rainforest floor at dawn.')).toBe('A rainforest floor at dawn.')
    expect(buildPrompt('location', null, '')).toBe('')
    expect(buildPrompt('relight', null, '')).toBe('')
  })
})

describe('extend and swap person', () => {
  it('gives extend the extend model alone', () => {
    expect(offersForTool('extend', TEST_OFFERS).map((o) => o.service)).toEqual(['example-extend-video'])
    expect(offersForTool('extend', TEST_OFFERS).every((o) => o.kind === 'extend')).toBe(true)
    // And never to a tool that changes the picture.
    expect(offersForTool('prompt', TEST_OFFERS).some((o) => o.kind === 'extend')).toBe(false)
  })

  it('has no swap while no seller a browser can reach takes a photo', () => {
    expect(toolAvailability('swap-person', TEST_OFFERS)).toMatchObject({ available: false, reason: 'no-offer' })
  })

  it('always tells the model what the tool does, with the user’s words after it', () => {
    expect(buildPrompt('extend', null, '')).toBe(EXTEND_LEAD)
    expect(buildPrompt('extend', null, '  She looks up and smiles ')).toBe(`${EXTEND_LEAD} She looks up and smiles`)
    expect(buildPrompt('swap-person', null, '')).toBe(SWAP_LEAD)
    expect(buildPrompt('swap-person', null, 'Keep the blue jacket')).toBe(`${SWAP_LEAD} Keep the blue jacket`)
  })

  it('needs a picture for a swap and for nothing else', () => {
    for (const kind of ALL) expect(needsReference(kind), kind).toBe(kind === 'swap-person')
    expect(takesNoPrompt('extend')).toBe(false)
  })
})

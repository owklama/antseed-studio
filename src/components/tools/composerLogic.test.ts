import { describe, expect, it, vi } from 'vitest'
import { buildPrompt, type LiveOffer, type LiveQuote, type LiveQuoteResult, type LiveRefusal } from '../../live'
import { offersByTool } from '../../live/offers.ts'
import { quoteLive, type QuoteFacts } from '../../live/quote.ts'
import { PROMPT_OFFER_ID, TEST_OFFERS } from '../../live/testOffers.ts'
import { TOOLS, getTool } from '../../studio/catalog'
import type { EditKind } from '../../studio/types'
import {
  buyLabel,
  directionToSend,
  editRequest,
  missingDirection,
  modelOptions,
  offerPriceLabel,
  pickOffer,
  pickResolution,
  pressPrimary,
  pricedRates,
  priceToShow,
  primaryButton,
  shortSeconds,
  type DirectionDraft,
  type PrimaryInput,
  type PrimaryPorts,
  type RelightMode,
} from './composerLogic'
import { DEFAULT_LIGHT } from './lightDirection'

/** The one offer of the seller snapshot a browser can use: 480p 0.0325, 720p 0.065, 1080p 0.13 USDC a second. */
const offer = offersByTool(TEST_OFFERS).prompt![0]

/** A second seller with the same model at a higher price, for the places that choose between offers. */
const dearer: LiveOffer = {
  ...offer,
  id: 'other:venice-video:example-video-to-video',
  sellerName: 'Example Seller C',
  resolutions: ['720p'],
  defaultResolution: '720p',
  rates: [{ resolution: '720p', perSecond: 80_000n, perEdit: 0n, label: '0.08 USDC / s' }],
}

const FACTS: QuoteFacts = {
  live: true,
  notLiveText: null,
  kind: 'prompt',
  range: { start: 2, end: 7 },
  resolution: '480p',
  offers: TEST_OFFERS,
  offerId: PROMPT_OFFER_ID,
  free: 840_750n,
  jobOpen: false,
  clipDuration: 15,
}

/** The real quote for five seconds at 480p, changed by `facts`. */
const quoteFor = (facts: Partial<QuoteFacts> = {}): LiveQuoteResult => quoteLive({ ...FACTS, ...facts })

function accepted(facts: Partial<QuoteFacts> = {}): LiveQuote {
  const quote = quoteFor(facts)
  if (!quote.ok) throw new Error(`expected a quote, got: ${quote.text}`)
  return quote
}

function refused(facts: Partial<QuoteFacts>): LiveRefusal {
  const quote = quoteFor(facts)
  if (quote.ok) throw new Error('expected a refusal')
  return quote
}

const notLive = (text: string) => refused({ live: false, notLiveText: text })

/** A composer that is ready to generate: live, funded, nothing missing. */
function ready(overrides: Partial<PrimaryInput> = {}): PrimaryInput {
  return {
    buyLabel: 'Generate',
    wired: true,
    toolReason: null,
    blocker: null,
    quote: accepted(),
    missingDirection: null,
    starting: false,
    ...overrides,
  }
}

describe('shortSeconds', () => {
  it('writes whole seconds with a unit', () => {
    expect(shortSeconds(5)).toBe('5s')
    expect(shortSeconds(4.6)).toBe('5s')
  })
})

describe('primaryButton', () => {
  it('generates at the exact price of the quote, written as the quote gives it', () => {
    expect(primaryButton(ready())).toEqual({
      action: 'generate',
      label: 'Generate',
      price: '$0.17 (0.1625 USDC)',
      message: null,
      tone: 'note',
    })
  })

  it('asks for a wallet, with no price on the button, when none is connected', () => {
    const button = primaryButton(ready({ blocker: 'no-wallet', quote: notLive('Connect a wallet to make real edits.') }))
    expect(button).toEqual({ action: 'connect', label: 'Connect wallet', price: null, message: null, tone: 'note' })
  })

  it('offers the switch to Base when the wallet is on another network', () => {
    const button = primaryButton(ready({ blocker: 'wrong-network', quote: notLive('Switch the wallet to Base.') }))
    expect(button.action).toBe('switch-network')
    expect(button.label).toBe('Switch to Base')
    expect(button.price).toBeNull()
    expect(button.message).toBe('Your wallet is on another network. Real edits are paid on Base.')
  })

  it('waits, disabled, with the reason, for every other thing in the way of live', () => {
    const starting = primaryButton(ready({ blocker: 'starting', quote: notLive('Looking for sellers…') }))
    expect(starting).toEqual({ action: 'blocked', label: 'Generate', price: null, message: 'Looking for sellers…', tone: 'note' })
    for (const blocker of ['other-tab', 'relay-unreachable', 'client-error'] as const) {
      const button = primaryButton(ready({ blocker, quote: notLive('The reason.') }))
      expect(button, blocker).toEqual({ action: 'blocked', label: 'Generate', price: null, message: 'The reason.', tone: 'problem' })
    }
  })

  it('offers to add funds when the deposit is short, saying by how much', () => {
    const button = primaryButton(ready({ quote: refused({ free: 100_000n }) }))
    expect(button.action).toBe('add-funds')
    expect(button.label).toBe('Add funds')
    expect(button.message).toBe('This edit costs 0.1625 USDC and the deposit has 0.1 USDC free. Add at least 0.0625 USDC.')
  })

  it('waits while the deposit is still being read, with the price in view', () => {
    const button = primaryButton(ready({ quote: refused({ free: null }) }))
    expect(button).toEqual({
      action: 'blocked',
      label: 'Generate',
      price: '$0.17 (0.1625 USDC)',
      message: 'Reading the deposit…',
      tone: 'note',
    })
  })

  it('asks for what the edit is missing before it asks for funds', () => {
    const button = primaryButton(ready({ quote: refused({ free: 0n }), missingDirection: 'Describe the change.' }))
    expect(button.action).toBe('blocked')
    expect(button.message).toBe('Describe the change.')
    expect(button.price).toBe('$0.17 (0.1625 USDC)')
  })

  it('is disabled with the seller’s line for every other refusal', () => {
    const cases: [Partial<QuoteFacts>, string, 'note' | 'problem'][] = [
      [{ range: null }, 'Select the seconds to edit.', 'note'],
      [{ range: { start: 2, end: 3 } }, 'Select at least 2 seconds.', 'problem'],
      [{ range: { start: 2.5, end: 7.5 } }, 'A real edit starts and ends on a whole second.', 'problem'],
      [{ jobOpen: true }, 'Another edit is still running. One at a time.', 'problem'],
      [{ offerId: 'gone' }, 'That seller is not offering this model right now. Choose another.', 'problem'],
    ]
    for (const [facts, text, tone] of cases) {
      const button = primaryButton(ready({ quote: refused(facts) }))
      expect(button.action, text).toBe('blocked')
      expect(button.message).toBe(text)
      expect(button.tone).toBe(tone)
    }
  })

  it('keeps the price in view for a refusal that has one', () => {
    expect(primaryButton(ready({ quote: refused({ jobOpen: true }) })).price).toBe('$0.17 (0.1625 USDC)')
    const overCap = primaryButton(ready({ quote: refused({ resolution: '1080p', range: { start: 0, end: 10 } }) }))
    expect(overCap.action).toBe('blocked')
    expect(overCap.price).toBe('$1.30 (1.3 USDC)')
    expect(overCap.message).toContain('One edit can cost at most $1.00')
  })

  it('says what the edit still has to be told, with the price, before it can generate', () => {
    const button = primaryButton(ready({ missingDirection: 'Pick a preset.' }))
    expect(button).toEqual({
      action: 'blocked',
      label: 'Generate',
      price: '$0.17 (0.1625 USDC)',
      message: 'Pick a preset.',
      tone: 'note',
    })
  })

  it('cannot be pressed again while the edit is starting', () => {
    const button = primaryButton(ready({ starting: true }))
    expect(button.action).toBe('blocked')
    expect(button.label).toBe('Starting…')
    expect(button.price).toBe('$0.17 (0.1625 USDC)')
  })

  it('never offers a wallet or funds for a tool no seller can run', () => {
    const reason = 'Extend is not connected to the network yet. Connected so far: Edit with prompt, Relight, Change location, Move camera, Change angle, Upscale.'
    for (const blocker of [null, 'no-wallet', 'wrong-network'] as const) {
      const button = primaryButton(
        ready({ buyLabel: 'Upscale', wired: false, toolReason: reason, blocker, quote: notLive('Connect a wallet to make real edits.') }),
      )
      expect(button, String(blocker)).toEqual({ action: 'blocked', label: 'Upscale', price: null, message: reason, tone: 'note' })
    }
  })
})

describe('pressPrimary', () => {
  const ports = () => ({
    requestConnect: vi.fn<PrimaryPorts['requestConnect']>(),
    switchToBase: vi.fn<PrimaryPorts['switchToBase']>(),
    openFunding: vi.fn<PrimaryPorts['openFunding']>(),
    generate: vi.fn<PrimaryPorts['generate']>(),
  })

  function press(input: PrimaryInput) {
    const spies = ports()
    pressPrimary(primaryButton(input), input.quote, spies)
    return spies
  }

  const untouched = (spies: ReturnType<typeof ports>, except: keyof PrimaryPorts | null) => {
    for (const name of Object.keys(spies) as (keyof PrimaryPorts)[]) {
      if (name !== except) expect(spies[name], name).not.toHaveBeenCalled()
    }
  }

  it('opens the wallet’s connect window, and nothing else', () => {
    const spies = press(ready({ blocker: 'no-wallet', quote: notLive('Connect a wallet to make real edits.') }))
    expect(spies.requestConnect).toHaveBeenCalledOnce()
    untouched(spies, 'requestConnect')
  })

  it('asks the wallet to switch to Base, and nothing else', () => {
    const spies = press(ready({ blocker: 'wrong-network', quote: notLive('Switch the wallet to Base.') }))
    expect(spies.switchToBase).toHaveBeenCalledOnce()
    untouched(spies, 'switchToBase')
  })

  it('opens the funding window with exactly what the edit is short', () => {
    const spies = press(ready({ quote: refused({ free: 100_000n }) }))
    expect(spies.openFunding).toHaveBeenCalledExactlyOnceWith(62_500n)
    untouched(spies, 'openFunding')
  })

  it('starts the edit with the very quote the button showed', () => {
    const input = ready()
    const spies = press(input)
    expect(spies.generate).toHaveBeenCalledExactlyOnceWith(input.quote)
    untouched(spies, 'generate')
  })

  it('does nothing when the button is blocked', () => {
    untouched(press(ready({ missingDirection: 'Describe the change.' })), null)
    untouched(press(ready({ starting: true })), null)
    untouched(press(ready({ quote: refused({ jobOpen: true }) })), null)
    untouched(press(ready({ wired: false, blocker: 'no-wallet', quote: notLive('Connect a wallet to make real edits.') })), null)
  })
})

describe('editRequest', () => {
  it('asks for the quoted seller and resolution, with words and the video only', () => {
    const quote = accepted({ resolution: '720p' })
    expect(editRequest('relight', { start: 2, end: 7 }, { prompt: '', preset: 'golden-hour' }, quote)).toEqual({
      kind: 'relight',
      range: { start: 2, end: 7 },
      prompt: '',
      preset: 'golden-hour',
      references: [],
      settings: [],
      mask: [],
      modelId: PROMPT_OFFER_ID,
      resolution: '720p',
    })
  })

  it('carries a preset id the network layer turns into the preset’s sentence', () => {
    const request = editRequest('relight', { start: 2, end: 7 }, { prompt: '', preset: 'golden-hour' }, accepted())
    expect(buildPrompt(request.kind, request.preset, request.prompt)).toBe('Relight the scene with low, warm golden-hour sun.')
  })

  it('sends a placed light as its sentence alone', () => {
    const direction = directionToSend({
      tool: getTool('relight'),
      prompt: '',
      promptOn: false,
      presetId: 'night',
      references: [],
      relightMode: 'custom',
      light: DEFAULT_LIGHT,
    })
    const request = editRequest('relight', { start: 2, end: 7 }, direction, accepted())
    expect(buildPrompt(request.kind, request.preset, request.prompt)).toBe(
      'Relight the scene with the main light above and to the right, in front of the subject.',
    )
  })
})

describe('editRequest for a tool that needs a picture', () => {
  const photo = { name: 'face.png', url: 'data:image/png;base64,AAAA' }
  const second = { name: 'other.png', url: 'data:image/png;base64,BBBB' }

  it('sends Swap person its picture, and only the first', () => {
    const request = editRequest('swap-person', { start: 2, end: 7 }, { prompt: '', preset: null, references: [photo, second] }, accepted())
    expect(request.references).toEqual([photo])
  })

  it('sends no picture for a tool whose models take none', () => {
    const request = editRequest('relight', { start: 2, end: 7 }, { prompt: 'warmer', preset: null, references: [photo] }, accepted())
    expect(request.references).toEqual([])
  })
})

describe('the offer and resolution in use', () => {
  it('follows the cheapest offer until one is chosen, and falls back when the chosen one is gone', () => {
    expect(pickOffer([], null)).toBeNull()
    expect(pickOffer([offer, dearer], null)).toBe(offer)
    expect(pickOffer([offer, dearer], dearer.id)).toBe(dearer)
    expect(pickOffer([offer, dearer], 'gone')).toBe(offer)
  })

  it('keeps the chosen resolution where the offer prices it, otherwise takes the offer’s cheapest', () => {
    expect(pickResolution(offer, '')).toBe('480p')
    expect(pickResolution(offer, '1080p')).toBe('1080p')
    expect(pickResolution(dearer, '1080p')).toBe('720p')
    expect(pickResolution(null, '720p')).toBe('')
  })

  it('has no named resolution for a seller that lists none', () => {
    const bare: LiveOffer = { ...offer, resolutions: [], defaultResolution: '', rates: [{ resolution: '', perSecond: 40_000n, perEdit: 0n, label: '0.04 USDC / s' }] }
    expect(pickResolution(bare, '720p')).toBe('')
    expect(pricedRates(bare)).toEqual([])
    expect(pricedRates(offer).map((rate) => rate.resolution)).toEqual(['480p', '720p', '1080p'])
    expect(offerPriceLabel(bare, '720p')).toBe('0.04 USDC / s')
  })
})

describe('the model menu', () => {
  it('lists each offer as its model, its seller and its price at the resolution in use, in the order given', () => {
    expect(modelOptions([offer, dearer], '720p')).toEqual([
      { value: offer.id, label: 'Example Video To Video', description: 'Example Seller A', aside: '0.065 USDC / s' },
      { value: dearer.id, label: 'Example Video To Video', description: 'Example Seller C', aside: '0.08 USDC / s' },
    ])
  })

  it('prices an offer at the resolution choosing it would switch to, and says so', () => {
    expect(offerPriceLabel(offer, '480p')).toBe('0.0325 USDC / s')
    expect(offerPriceLabel(dearer, '480p')).toBe('0.08 USDC / s at 720p')
  })
})

describe('the price in the price cell', () => {
  it('is the quote’s own total, as the quote writes it', () => {
    expect(priceToShow(accepted())).toBe('$0.17 (0.1625 USDC)')
    expect(priceToShow(accepted({ resolution: '1080p', range: { start: 0, end: 3 } }))).toBe('$0.39 (0.39 USDC)')
  })

  it('stays in view for a refusal that could be priced', () => {
    expect(priceToShow(refused({ free: 0n }))).toBe('$0.17 (0.1625 USDC)')
    expect(priceToShow(refused({ jobOpen: true }))).toBe('$0.17 (0.1625 USDC)')
  })

  it('is in view before the studio is live, once a seller lists the tool', () => {
    expect(priceToShow(notLive('Connect a wallet to make real edits.'))).toBe('$0.17 (0.1625 USDC)')
    expect(priceToShow(notLive('Switch the wallet to Base.'))).toBe(accepted().totalLabel)
  })

  it('is absent when there is nothing to price: no seller listed, no seconds, a length no edit can have', () => {
    expect(priceToShow(refused({ live: false, notLiveText: 'Connect a wallet to make real edits.', offers: [] }))).toBeNull()
    expect(priceToShow(refused({ live: false, range: null }))).toBeNull()
    expect(priceToShow(refused({ range: null }))).toBeNull()
    expect(priceToShow(refused({ range: { start: 2, end: 3 } }))).toBeNull()
  })
})

describe('buyLabel', () => {
  it('names a tool that takes no direction, and says Generate for the rest', () => {
    const labels = Object.fromEntries(TOOLS.map((tool) => [tool.kind, buyLabel(tool)]))
    expect(labels).toEqual({
      prompt: 'Generate',
      'swap-person': 'Generate',
      location: 'Generate',
      relight: 'Generate',
      camera: 'Generate',
      angle: 'Generate',
      upscale: 'Upscale',
      extend: 'Generate',
    })
  })
})

const PHOTO = { name: 'face.jpg', url: 'data:image/jpeg;base64,AAAA' }

function draft(kind: EditKind, overrides: Partial<DirectionDraft> = {}): DirectionDraft {
  return {
    tool: getTool(kind),
    prompt: '',
    promptOn: false,
    presetId: null,
    references: [],
    relightMode: 'presets',
    light: DEFAULT_LIGHT,
    ...overrides,
  }
}

describe('directionToSend', () => {
  it('sends a required prompt trimmed, with the pictures', () => {
    expect(directionToSend(draft('location', { prompt: '  A night market  ', references: [PHOTO] }))).toEqual({
      prompt: 'A night market',
      preset: null,
      references: [PHOTO],
    })
  })

  it('leaves an optional prompt behind while its switch is off', () => {
    const typed = draft('swap-person', { prompt: 'Keep the jacket', references: [PHOTO] })
    expect(directionToSend(typed).prompt).toBe('')
    expect(directionToSend({ ...typed, promptOn: true }).prompt).toBe('Keep the jacket')
  })

  it('sends a camera preset with or without words', () => {
    expect(directionToSend(draft('camera', { presetId: 'push-in' }))).toEqual({
      prompt: '',
      preset: 'push-in',
      references: [],
    })
    expect(directionToSend(draft('camera', { presetId: 'push-in', prompt: 'Slowly', promptOn: true })).prompt).toBe(
      'Slowly',
    )
  })

  it('never sends a prompt or pictures for a tool that takes none', () => {
    expect(directionToSend(draft('upscale', { prompt: 'x', promptOn: true, references: [PHOTO] }))).toEqual({
      prompt: '',
      preset: null,
      references: [],
    })
  })

  it('sends only the relight panel that is showing', () => {
    const filled = draft('relight', { presetId: 'golden-hour', prompt: 'Candlelight', references: [PHOTO] })
    expect(directionToSend({ ...filled, relightMode: 'presets' })).toEqual({
      prompt: '',
      preset: 'golden-hour',
      references: [],
    })
    expect(directionToSend({ ...filled, relightMode: 'custom' })).toEqual({
      prompt: 'Relight the scene with the main light above and to the right, in front of the subject.',
      preset: 'Light from the top right',
      references: [],
    })
    expect(directionToSend({ ...filled, relightMode: 'prompt' })).toEqual({
      prompt: 'Candlelight',
      preset: null,
      references: [PHOTO],
    })
  })
})

describe('missingDirection', () => {
  function missing(kind: EditKind, overrides: Partial<DirectionDraft> = {}): string | null {
    const full = draft(kind, overrides)
    const tool = getTool(kind)
    return missingDirection({
      kind,
      promptMode: tool.prompt,
      hasPresets: tool.presets.length > 0,
      relightMode: full.relightMode,
      direction: directionToSend(full),
    })
  }

  it('asks a tool with a required prompt to describe the change', () => {
    expect(missing('prompt')).toBe('Describe the change.')
    expect(missing('location', { prompt: '   ' })).toBe('Describe the change.')
    expect(missing('location', { prompt: 'A night market' })).toBeNull()
  })

  it('asks nothing of a tool whose prompt is optional and that has no presets', () => {
    expect(missing('swap-person')).toBeNull()
    expect(missing('extend')).toBeNull()
    expect(missing('upscale')).toBeNull()
  })

  it('takes a preset or a prompt from the camera and angle tools', () => {
    for (const kind of ['camera', 'angle'] as const) {
      expect(missing(kind)).toBe('Pick a preset, or describe the change.')
      expect(missing(kind, { presetId: 'push-in' })).toBeNull()
      expect(missing(kind, { prompt: 'Slowly', promptOn: true })).toBeNull()
      // Typed, but switched off: it would not be sent, so it does not count.
      expect(missing(kind, { prompt: 'Slowly' })).toBe('Pick a preset, or describe the change.')
    }
  })

  it('asks the relight tool for what its showing panel needs', () => {
    const modes: [RelightMode, string | null, Partial<DirectionDraft>][] = [
      ['presets', 'Pick a preset.', { presetId: 'night' }],
      ['custom', null, {}],
      ['prompt', 'Describe the light.', { prompt: 'Candlelight' }],
    ]
    for (const [relightMode, advice, filled] of modes) {
      expect(missing('relight', { relightMode }), relightMode).toBe(advice)
      expect(missing('relight', { relightMode, ...filled }), relightMode).toBeNull()
    }
    // A preset chosen on the first panel does not carry the prompt panel.
    expect(missing('relight', { relightMode: 'prompt', presetId: 'night' })).toBe('Describe the light.')
  })
})

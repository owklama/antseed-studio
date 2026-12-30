import { describe, expect, it } from 'vitest'
import { offersByTool, rateOf, toLiveOffer } from './offers.ts'
import { quoteLive, type QuoteFacts } from './quote.ts'
import { PROMPT_OFFER_ID, TEST_OFFERS } from './testOffers.ts'

const FACTS: QuoteFacts = {
  live: true,
  notLiveText: null,
  kind: 'prompt',
  range: { start: 2, end: 7 },
  resolution: '480p',
  offers: TEST_OFFERS,
  offerId: null,
  free: 840_750n,
  jobOpen: false,
  clipDuration: 27.58,
}

const refusal = (facts: Partial<QuoteFacts>) => {
  const result = quoteLive({ ...FACTS, ...facts })
  if (result.ok) throw new Error('expected a refusal')
  return result
}

describe('offers for the regions', () => {
  const offer = toLiveOffer(TEST_OFFERS.find((o) => o.id === PROMPT_OFFER_ID)!)

  it('carries the seller, the model, and resolutions smallest first', () => {
    expect(offer).toMatchObject({ id: PROMPT_OFFER_ID, sellerName: 'Example Seller A', service: 'example-video-to-video', modelName: 'Example Video To Video', defaultResolution: '480p' })
    expect(offer.resolutions).toEqual(['480p', '720p', '1080p'])
  })

  it('prices a second in base units from the same code that prices the request', () => {
    expect(offer.rates.map((r) => [r.resolution, r.perSecond, r.perEdit])).toEqual([
      ['480p', 32_500n, 0n],
      ['720p', 65_000n, 0n],
      ['1080p', 130_000n, 0n],
    ])
    expect(offer.rates[0].label).toBe('0.0325 USDC / s')
  })

  it('has no rate for a resolution the seller does not price', () => {
    expect(rateOf(offer.offer, '4k')).toBeNull()
  })

  it('lists usable offers per live tool, and none for a tool no seller can run', () => {
    const byTool = offersByTool(TEST_OFFERS)
    expect(Object.keys(byTool).sort()).toEqual(['angle', 'camera', 'extend', 'location', 'prompt', 'relight', 'swap-person', 'upscale'])
    expect(byTool.extend!.map((o) => o.service)).toEqual(['example-extend-video'])
    expect(byTool['swap-person']).toEqual([])
    expect(byTool.relight!.map((o) => o.id)).toEqual([PROMPT_OFFER_ID])
  })
})

describe('quoting a real edit', () => {
  it('prices whole seconds exactly, and needs just that much free', () => {
    const quote = quoteLive(FACTS)
    expect(quote).toMatchObject({ ok: true, seconds: 5, perSecond: 32_500n, total: 162_500n, needsFree: 162_500n, resolution: '480p', totalLabel: '$0.17 (0.1625 USDC)' })
    if (quote.ok) expect(quote.offer.id).toBe(PROMPT_OFFER_ID)
  })

  it('starts with less free than the 1.00 a seller suggests, as long as the price is covered', () => {
    expect(quoteLive({ ...FACTS, free: 162_500n }).ok).toBe(true)
  })

  it('uses the chosen offer, and the cheapest resolution when none is chosen', () => {
    expect(quoteLive({ ...FACTS, offerId: PROMPT_OFFER_ID, resolution: '720p' })).toMatchObject({ ok: true, total: 325_000n })
    expect(quoteLive({ ...FACTS, resolution: '' })).toMatchObject({ ok: true, resolution: '480p', total: 162_500n })
  })

  it('refuses outside live mode with the reason it is not live', () => {
    expect(refusal({ live: false, notLiveText: 'Switch the wallet to Base.' })).toMatchObject({ reason: 'not-live', text: 'Switch the wallet to Base.' })
    expect(refusal({ live: false }).text).toBe('Connect a wallet to make real edits.')
  })

  it('still says what the edit would cost when it is not live, with the same figures a live quote has', () => {
    const live = quoteLive(FACTS)
    const shown = refusal({ live: false, free: null })
    if (!live.ok) throw new Error('expected a quote')
    expect(shown).toEqual({ ok: false, reason: 'not-live', text: 'Connect a wallet to make real edits.', total: live.total, totalLabel: live.totalLabel, seconds: live.seconds, perSecond: live.perSecond, offer: live.offer, resolution: live.resolution })
    expect(refusal({ live: false, resolution: '1080p', range: { start: 0, end: 7 } })).toMatchObject({ reason: 'not-live', total: 910_000n, seconds: 7, resolution: '1080p' })
  })

  it('never lets a price through as a go-ahead: not live stays a refusal whatever is free or running', () => {
    for (const facts of [{ free: 10_000_000n }, { jobOpen: true }, { free: 0n }]) {
      expect(refusal({ live: false, ...facts })).toMatchObject({ ok: false, reason: 'not-live', total: 162_500n })
    }
    // Above the one-edit limit the price is still shown; the limit is stated once the visitor is live.
    expect(refusal({ live: false, resolution: '1080p', range: { start: 0, end: 10 } })).toMatchObject({ reason: 'not-live', total: 1_300_000n })
  })

  it('gives no price when not live and there is nothing to price', () => {
    const bare = { ok: false, reason: 'not-live', text: 'Connect a wallet to make real edits.' }
    expect(refusal({ live: false, range: null })).toEqual(bare)
    expect(refusal({ live: false, kind: 'swap-person' })).toEqual(bare)
    expect(refusal({ live: false, offers: [] })).toEqual(bare)
    expect(refusal({ live: false, range: { start: 2.5, end: 7 } })).toEqual(bare)
    expect(refusal({ live: false, range: { start: 2, end: 3 } })).toEqual(bare)
  })

  it('refuses a tool with no seller', () => {
    expect(refusal({ kind: 'swap-person' })).toMatchObject({ reason: 'no-offer', text: 'No seller is offering a model for Swap person right now. Check again in a minute.' })
    expect(refusal({ offers: [] }).reason).toBe('no-offer')
    expect(refusal({ offerId: 'gone:venice-video:example' }).reason).toBe('no-offer')
  })

  it('refuses no range, and a range off the whole second', () => {
    expect(refusal({ range: null }).reason).toBe('no-range')
    expect(refusal({ range: { start: 2.5, end: 7.5 } }).reason).toBe('not-whole-seconds')
    expect(refusal({ range: { start: 25, end: 30 } }).reason).toBe('not-whole-seconds')
  })

  it('refuses under 2 seconds and over 45', () => {
    expect(refusal({ range: { start: 2, end: 3 } })).toMatchObject({ reason: 'too-short', text: 'Select at least 2 seconds.' })
    expect(refusal({ range: { start: 0, end: 46 }, clipDuration: 60 }).reason).toBe('too-long')
  })

  it('refuses a resolution the seller does not price', () => {
    expect(refusal({ resolution: '4k' }).reason).toBe('cannot-price')
  })

  it('refuses above 1.00 USDC and says what to change', () => {
    const result = refusal({ range: { start: 0, end: 8 }, resolution: '1080p' })
    expect(result).toMatchObject({ reason: 'over-cap', total: 1_040_000n })
    expect(result.text).toContain('at most $1.00')
    expect(quoteLive({ ...FACTS, range: { start: 0, end: 7 }, resolution: '1080p', free: 2_000_000n })).toMatchObject({ ok: true, total: 910_000n })
  })

  it('refuses while another edit is open', () => {
    expect(refusal({ jobOpen: true })).toMatchObject({ reason: 'busy', total: 162_500n })
  })

  it('refuses when the deposit has less free than the price, and says how much more', () => {
    const result = refusal({ free: 100_000n })
    expect(result).toMatchObject({ reason: 'not-enough-free', shortBy: 62_500n, total: 162_500n })
    expect(result.text).toBe('This edit costs 0.1625 USDC and the deposit has 0.1 USDC free. Add at least 0.0625 USDC.')
    expect(refusal({ free: null }).reason).toBe('not-enough-free')
  })
})

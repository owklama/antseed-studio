import { describe, expect, it } from 'vitest'
import { getOffer, offersFor, quoteSampleEdit, TOOLS } from './catalog'
import { formatClock, formatSeconds, formatTimecode, formatUsd } from './format'
import { shortAddress } from '../network/funding'

describe('quoteSampleEdit', () => {
  const wan = getOffer('fal-ai/wan/v2.7/edit-video')

  it('prices per whole second at the chosen resolution', () => {
    expect(quoteSampleEdit(wan, 5, '720p')).toEqual({
      ok: true,
      quote: { seconds: 5, resolution: '720p', perSecondUsd: 0.1, perClipUsd: 0, totalUsd: 0.5 },
    })
    const hd = quoteSampleEdit(wan, 5, '1080p')
    expect(hd.ok && hd.quote.totalUsd).toBe(0.75)
  })

  it('refuses a length outside what the model takes', () => {
    expect(quoteSampleEdit(wan, 1, '720p')).toEqual({ ok: false, reason: 'too-short', limitSeconds: 2 })
    expect(quoteSampleEdit(wan, 11, '720p')).toEqual({ ok: false, reason: 'too-long', limitSeconds: 10 })
  })

  it('refuses a resolution the seller has no price for', () => {
    expect(quoteSampleEdit(wan, 5, '4k')).toEqual({ ok: false, reason: 'no-price', limitSeconds: null })
  })

  it('charges per clip when the model has no per-second price', () => {
    const topaz = quoteSampleEdit(getOffer('topaz-video-upscale'), 8, '2x')
    expect(topaz.ok && topaz.quote.totalUsd).toBe(0.0441)
  })

  it('does not leak float noise into totals', () => {
    const kling = quoteSampleEdit(getOffer('kling/v4/video-to-video/edit'), 7, '1080p')
    expect(kling.ok && kling.quote.totalUsd).toBe(2.198)
  })
})

describe('tools', () => {
  it('every tool points at offers that exist and have a price', () => {
    for (const tool of TOOLS) {
      const offers = offersFor(tool.kind)
      expect(offers.length).toBeGreaterThan(0)
      for (const offer of offers) expect(offer.tiers.length).toBeGreaterThan(0)
    }
  })

  it('a tool that needs a reference image only lists models that take one', () => {
    for (const tool of TOOLS.filter((t) => t.reference === 'required')) {
      for (const offer of offersFor(tool.kind)) expect(offer.takesReference).toBe(true)
    }
  })
})

describe('format', () => {
  it('formats clock and timecode', () => {
    expect(formatClock(75.4)).toBe('01:15')
    expect(formatTimecode(75.43)).toBe('01:15.4')
    expect(formatTimecode(0)).toBe('00:00.0')
  })

  it('formats prices without hiding small amounts', () => {
    expect(formatUsd(0)).toBe('$0.00')
    expect(formatUsd(1.5)).toBe('$1.50')
    expect(formatUsd(0.5)).toBe('$0.50')
    expect(formatUsd(0.0441)).toBe('$0.044')
    expect(formatUsd(0.05)).toBe('$0.05')
    expect(formatUsd(8.314)).toBe('$8.31')
  })

  it('formats lengths and addresses', () => {
    expect(formatSeconds(1)).toBe('1 second')
    expect(formatSeconds(4.6)).toBe('5 seconds')
    expect(shortAddress('0x7a3F9c2E41b8D06f5A1e94C7bD3028f6E5c1A9d4')).toBe('0x7a3F…A9d4')
  })
})

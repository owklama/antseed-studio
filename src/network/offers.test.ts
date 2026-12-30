import { sellerSummaryFromMetadata } from '@antseed/web-sdk'
import { describe, expect, it } from 'vitest'
import { SELLER_A, SELLER_B, SELLER_C, SELLER_SNAPSHOT } from './fixtures/sellerSnapshot.ts'
import { defaultOffer, editOffers, lowestResolution, quoteEdit, type EditOffer } from './offers.ts'

const offers = editOffers(SELLER_SNAPSHOT.map(sellerSummaryFromMetadata))

function offer(peerId: string, service: string): EditOffer {
  const found = offers.find((candidate) => candidate.peerId === peerId && candidate.service === service)
  if (!found) throw new Error(`no offer ${service}`)
  return found
}

describe('reading offers from a seller snapshot', () => {
  it('lists every priced service that takes a source video, and nothing else', () => {
    expect(offers.map((o) => `${o.sellerName} ${o.service}`).sort()).toEqual([
      'Example Seller A example-extend-video',
      'Example Seller A example-video-to-video',
      'Example Seller A example-video-upscale',
      'Example Seller B example/recast',
      'Example Seller B example/v1/edit-video',
      'Seller cccccc example-video-to-video',
    ])
  })

  it('leaves out a service with no announced price: the buyer would refuse it', () => {
    expect(offers.some((o) => o.service === 'example-unpriced-edit')).toBe(false)
  })

  it('carries what a request needs: provider, protocol and the seller', () => {
    const edit = offer(SELLER_A, 'example-video-to-video')
    expect(edit).toMatchObject({ provider: 'venice-video', protocol: 'venice-video', peerId: SELLER_A, reachable: true, blocked: null })
    expect(edit.seller.peerId).toBe(SELLER_A)
    expect(offer(SELLER_B, 'example/v1/edit-video').protocol).toBe('fal-video')
  })

  it('reads health from the seller, and unknown when it reports none', () => {
    expect(offer(SELLER_A, 'example-video-to-video').health).toBe('healthy')
    expect(offer(SELLER_A, 'example-extend-video').health).toBe('unknown')
    expect(offer(SELLER_C, 'example-video-to-video').health).toBe('failing')
  })

  it('blocks a seller without WebRTC: a browser cannot reach it', () => {
    const edit = offer(SELLER_B, 'example/v1/edit-video')
    expect(edit.reachable).toBe(false)
    expect(edit.blocked).toMatch(/browser/)
  })

  it('blocks a model that needs media this page does not send', () => {
    const reachable = { ...offer(SELLER_B, 'example/recast') }
    expect(reachable.requiredInputs).toEqual(['video', 'reference_image'])
    // Even on a reachable seller it stays blocked.
    const sellerB = SELLER_SNAPSHOT.find((peer) => peer.peerId === SELLER_B)!
    const withWebrtc = sellerSummaryFromMetadata({ ...sellerB, capabilities: [...(sellerB.capabilities ?? []), 'transport.webrtc.v1'] })
    const recast = editOffers([withWebrtc]).find((o) => o.service === 'example/recast')!
    expect(recast.reachable).toBe(true)
    // It takes the video and a photo, both of which this page sends, but a fal seller has to name the photo's field.
    expect(recast.kind).toBe('reference')
    expect(recast.blocked).toBe('The seller does not say which field takes the reference picture')
  })

  it('tells a prompt edit from an extend model and from a model that takes no prompt', () => {
    expect(offer(SELLER_A, 'example-video-to-video').kind).toBe('prompt')
    expect(offer(SELLER_A, 'example-extend-video').kind).toBe('extend')
    expect(offer(SELLER_A, 'example-video-upscale').kind).toBe('other')
  })

  it('keeps an upscaler out of the prompt edits when its seller lists `prompt` for it, as Antseed’s Venice seller does for every model', () => {
    const sellers = SELLER_SNAPSHOT.map(sellerSummaryFromMetadata).map((seller) => {
      const services = seller.providerServiceCapabilities?.['venice-video']?.services
      const upscaler = services?.['example-video-upscale']
      if (seller.peerId !== SELLER_A || !services || !upscaler) return seller
      // What @antseed/provider-venice-video announces for a model Venice marks `video_input`.
      const announced = { outputs: upscaler.outputs, video: { ...upscaler.video, inputs: ['video', 'reference_image'] }, supportedParameters: ['duration', 'image_url', 'prompt', 'video_url'] }
      return { ...seller, providerServiceCapabilities: { ...seller.providerServiceCapabilities, 'venice-video': { services: { ...services, 'example-video-upscale': announced } } } } as typeof seller
    })
    const upscaler = editOffers(sellers).find((o) => o.service === 'example-video-upscale')
    expect(upscaler).toMatchObject({ kind: 'other', blocked: null })
  })

  it('takes a model for a prompt edit when the seller lists `prompt` among its fields instead of its inputs', () => {
    expect(offer(SELLER_C, 'example-video-to-video').kind).toBe('prompt')
  })

  it('knows which sellers need the sound choice spelled out, and their default', () => {
    expect(offer(SELLER_C, 'example-video-to-video')).toMatchObject({ takesAudioChoice: true, audioDefault: true })
    expect(offer(SELLER_A, 'example-video-to-video').takesAudioChoice).toBe(false)
    expect(offer(SELLER_A, 'example-video-upscale').audioDefault).toBe(false)
  })

  it('finds the lowest resolution whatever order the seller lists them in', () => {
    expect(lowestResolution(offer(SELLER_A, 'example-video-to-video'))).toBe('480p')
    expect(lowestResolution(offer(SELLER_B, 'example/recast'))).toBe('768P')
    expect(lowestResolution(offer(SELLER_A, 'example-video-upscale'))).toBe('2x')
  })
})

describe('quoting an edit', () => {
  const edit = offer(SELLER_A, 'example-video-to-video')

  it('prices seconds × the rate of the chosen resolution, in whole USDC base units', () => {
    const quote = quoteEdit(edit, { prompt: 'sketch', seconds: 5, resolution: '480p' })
    expect(quote).toEqual({ ok: true, usdc: 162_500n, lines: [{ text: '5 s × $0.0325', usdc: 162_500n }] })
  })

  it('charges the dearer tier for a larger picture', () => {
    const quote = quoteEdit(edit, { prompt: 'sketch', seconds: 5, resolution: '1080p' })
    expect(quote.ok && quote.usdc).toBe(650_000n)
  })

  it('does not depend on the source bytes', () => {
    const withSource = quoteEdit(edit, { prompt: 'sketch', seconds: 5, resolution: '480p', videoDataUrl: `data:video/mp4;base64,${'A'.repeat(4000)}` })
    expect(withSource.ok && withSource.usdc).toBe(162_500n)
  })

  it('prices a flat per-video model once, whatever the length', () => {
    const quote = quoteEdit(offer(SELLER_A, 'example-video-upscale'), { prompt: '', seconds: 5, resolution: '2x' })
    expect(quote).toEqual({ ok: true, usdc: 44_000n, lines: [{ text: '1 video × $0.044', usdc: 44_000n }] })
  })

  it('prices a fal seller by its plain-number duration', () => {
    const quote = quoteEdit(offer(SELLER_B, 'example/v1/edit-video'), { prompt: 'sketch', seconds: 7, resolution: '720p' })
    expect(quote.ok && quote.usdc).toBe(70_000n)
  })

  it('refuses a resolution the seller does not list, in the seller’s spelling', () => {
    expect(quoteEdit(edit, { prompt: 'sketch', seconds: 5, resolution: '360p' })).toMatchObject({ ok: false })
    expect(quoteEdit(offer(SELLER_B, 'example/recast'), { prompt: '', seconds: 5, resolution: '768p' })).toMatchObject({ ok: false })
  })

  it('refuses a length the seller does not list', () => {
    const quote = quoteEdit(offer(SELLER_B, 'example/v1/edit-video'), { prompt: 'sketch', seconds: 12, resolution: '720p' })
    expect(quote).toEqual({ ok: false, problem: 'length', reason: 'This model takes 2 to 10 seconds; the source is 12' })
  })

  it('refuses a length that is not whole seconds', () => {
    expect(quoteEdit(edit, { prompt: 'sketch', seconds: 5.2, resolution: '480p' })).toMatchObject({ ok: false })
    expect(quoteEdit(edit, { prompt: 'sketch', seconds: 0, resolution: '480p' })).toMatchObject({ ok: false })
  })
})

describe('the preselected offer', () => {
  it('is the cheapest prompt edit a browser can run on a seller that is not failing', () => {
    // Seller C is cheaper but failing, Seller B cheaper still but unreachable, and the extend model is not an edit.
    expect(defaultOffer(offers, 5)).toBe(offer(SELLER_A, 'example-video-to-video'))
  })

  it('is nothing when no offer fits', () => {
    expect(defaultOffer(offers.filter((o) => o.peerId !== SELLER_A), 5)).toBeNull()
  })
})

describe('a model that takes a photo of a person', () => {
  /** Seller A with one more service: a reference-to-video model, as a seller announces it. */
  function withReferenceModel(change: { priced?: boolean; fields?: string[]; required?: string[] } = {}) {
    const summary = structuredClone(sellerSummaryFromMetadata(SELLER_SNAPSHOT.find((peer) => peer.peerId === SELLER_A)!))
    const name = 'example-reference-to-video'
    const provider = 'venice-video'
    summary.providerServiceCapabilities![provider].services[name] = {
      inputs: ['text', 'image', 'video'],
      outputs: ['video'],
      ...(change.fields ? { supportedParameters: change.fields } : {}),
      video: { inputs: ['reference_image', 'reference_video'], requiredInputs: (change.required ?? ['reference_image']) as never, resolutions: ['720p', '1080p'], durationsSeconds: [5, 8] },
    }
    summary.providerServiceApiProtocols![provider].services[name] = ['venice-video']
    summary.providerServiceUnitBillingModels![provider].services[name] = {
      'venice-video': {
        version: 1,
        components: [
          { unit: 'video_seconds', priceUsd: 0.089, match: { resolution: '1080p', ...(change.priced === false ? {} : { reference_video: 'true' }) } },
          { unit: 'video_seconds', priceUsd: 0.05, match: { resolution: '720p', ...(change.priced === false ? {} : { reference_video: 'true' }) } },
        ],
      },
    }
    return editOffers([summary]).find((o) => o.service === name)!
  }

  it('is listed though it takes the video only as a reference, and is told apart from the other kinds', () => {
    const model = withReferenceModel()
    expect(model).toMatchObject({ kind: 'reference', sourceAs: 'reference', referenceImageField: 'reference_image_urls', blocked: null, requiredInputs: ['reference_image'] })
    // The edits that change the source itself are untouched.
    expect(offer(SELLER_A, 'example-video-to-video')).toMatchObject({ kind: 'prompt', sourceAs: 'video', referenceImageField: null })
    expect(offer(SELLER_A, 'example-extend-video')).toMatchObject({ kind: 'extend', sourceAs: 'video' })
  })

  it('uses the field the seller names for the picture', () => {
    expect(withReferenceModel({ fields: ['prompt', 'duration', 'reference_image_url'] }).referenceImageField).toBe('reference_image_url')
  })

  it('stays blocked when it needs something this page does not send', () => {
    expect(withReferenceModel({ required: ['reference_image', 'audio'] }).blocked).toBe('Needs audio, which this page does not send yet')
  })

  it('is priced by the seconds, with the reference video the seller charges for', () => {
    const model = withReferenceModel()
    expect(quoteEdit(model, { prompt: 'swap', seconds: 5, resolution: '1080p' })).toMatchObject({ ok: true, usdc: 445_000n })
    expect(quoteEdit(model, { prompt: 'swap', seconds: 5, resolution: '1080p', referenceImage: 'data:image/jpeg;base64,AAAA' })).toMatchObject({ ok: true, usdc: 445_000n })
    expect(quoteEdit(model, { prompt: 'swap', seconds: 6, resolution: '1080p' })).toMatchObject({ ok: false })
  })

  it('has no price when the seller lists none for a reference video: the buyer would refuse the request', () => {
    expect(quoteEdit(withReferenceModel({ priced: false }), { prompt: 'swap', seconds: 5, resolution: '1080p' })).toEqual({ ok: false, reason: 'The seller lists no price for a reference video' })
  })
})

import { sellerSummaryFromMetadata } from '@antseed/web-sdk'
import { describe, expect, it } from 'vitest'
import { SAMPLE_SELLERS, SAMPLE_SELLER_ONE, SAMPLE_SELLER_TWO, SAMPLE_SNAPSHOT } from './fixtures/generationSellers.ts'
import { MAX_VIDEO_REFERENCES, videoReferenceLimit, PLACEHOLDER_BELOW_USD, imageOffers, priceRequest, priceStanding, scalesBy, videoGenOffers, type UnitModel } from './generationOffers.ts'
import { imageRequest } from './imageRequest.ts'

const images = imageOffers(SAMPLE_SELLERS)
const videos = videoGenOffers(SAMPLE_SELLERS)
const image = (service: string, peer = SAMPLE_SELLER_ONE) => images.find((offer) => offer.service === service && offer.peerId === peer)
const video = (service: string) => videos.find((offer) => offer.service === service)
const model = (...prices: number[]): UnitModel => ({ version: 1, components: prices.map((priceUsd) => ({ unit: 'output_images', priceUsd })) }) as UnitModel

describe('price standing', () => {
  it('calls a model free only when every price is zero', () => {
    expect(priceStanding(model(0))).toBe('free')
    expect(priceStanding(model(0, 0))).toBe('free')
    expect(priceStanding(model(0, 0.02))).toBe('priced')
  })

  it('takes a price under a hundredth of a cent as a placeholder', () => {
    expect(priceStanding(model(0.000022))).toBe('placeholder')
    expect(priceStanding(model(PLACEHOLDER_BELOW_USD))).toBe('priced')
    expect(priceStanding(model(0.002))).toBe('priced')
  })
})

describe('image offers', () => {
  it('keeps what a browser can buy from a prompt, with the fields each seller lists', () => {
    expect(images.map((offer) => `${offer.sellerName}: ${offer.service}`).sort()).toEqual([
      'Sample Seller One: example-sketch-1',
      'Sample Seller One: flux-2-pro',
      'Sample Seller One: gpt-image-2',
      'Sample Seller One: z-image-turbo',
      'Sample Seller Two: flux-2-pro',
    ])
    expect(image('z-image-turbo')).toMatchObject({ kind: 'image', protocol: 'openai-images', provider: 'openai', free: true, fields: ['n', 'response_format', 'size'] })
    expect(image('gpt-image-2')).toMatchObject({ free: false, fields: [] })
  })

  it('leaves out a test price, a failing service, an edit model and a seller without WebRTC', () => {
    expect(image('nano-banana-2')).toBeUndefined()
    expect(image('qwen-image-3')).toBeUndefined()
    expect(image('gpt-image-2-edit')).toBeUndefined()
    // The unreachable seller's gpt-image-2 is the cheapest of all and still not offered.
    expect(images.filter((offer) => offer.service === 'gpt-image-2')).toHaveLength(1)
  })

  it('gives every offer an id of its own', () => {
    expect(new Set(images.map((offer) => offer.id)).size).toBe(images.length)
    expect(image('flux-2-pro', SAMPLE_SELLER_TWO)?.id).not.toBe(image('flux-2-pro')?.id)
  })
})

describe('video offers', () => {
  it('keeps the models that run from a prompt or from frames, as "create"', () => {
    expect(
      videos
        .filter((offer) => offer.mode === 'create')
        .map((offer) => offer.service)
        .sort(),
    ).toEqual([
      'example/kling-video/v3/standard/image-to-video',
      'example/kling-video/v3/standard/text-to-video',
      'seedance-2-0-image-to-video',
      'seedance-2-0-text-to-video',
      'veo-3-1-text-to-video',
    ])
    for (const offer of videos.filter((candidate) => candidate.mode === 'create')) {
      expect(offer, offer.service).toMatchObject({ takesPrompt: true, sourceVideo: null, referenceVideo: null, references: null, sound: null, lengthFrom: 'choice' })
    }
  })

  it('leaves out one that takes no length, a test price, and a reference model with no field for its references', () => {
    expect(video('example/wan-3/frames')).toBeUndefined()
    expect(video('example/grok-imagine/text-to-video')).toBeUndefined()
    expect(video('example/mystery/reference-to-video')).toBeUndefined()
  })

  it('believes a seller that says its model takes reference pictures, even when its field list names no field for them', () => {
    // The made-up Venice reference model, with a list of fields added that leaves the media fields out.
    const sellers = JSON.parse(JSON.stringify(SAMPLE_SELLERS)) as typeof SAMPLE_SELLERS
    let found = false
    JSON.stringify(sellers, (_key, value: unknown) => {
      const capabilities = (value as { 'pixverse-v7-reference-to-video'?: { supportedParameters?: string[]; video?: unknown } } | null)?.['pixverse-v7-reference-to-video']
      if (capabilities?.video) {
        capabilities.supportedParameters = ['aspect_ratio', 'duration', 'resolution']
        found = true
      }
      return value
    })
    expect(found).toBe(true)
    const offer = videoGenOffers(sellers).find((candidate) => candidate.service === 'pixverse-v7-reference-to-video')
    expect(offer).toMatchObject({ mode: 'reference', references: { field: 'reference_image_urls', required: true } })
  })

  it('gives a Venice model named for references a place for them when its field list names only settings', () => {
    // As a seller on the network lists it: no `video` block, and fields without one for a picture.
    const sellers = JSON.parse(JSON.stringify(SAMPLE_SELLERS)) as typeof SAMPLE_SELLERS
    JSON.stringify(sellers, (_key, value: unknown) => {
      const all = value as Record<string, { supportedParameters?: string[]; video?: unknown }> | null
      if (all?.['pixverse-v7-reference-to-video']?.video) all['pixverse-v7-reference-to-video'] = { supportedParameters: ['aspect_ratio', 'audio', 'duration', 'prompt', 'resolution'] }
      return value
    })
    const offer = videoGenOffers(sellers).find((candidate) => candidate.service === 'pixverse-v7-reference-to-video')
    expect(offer).toMatchObject({ mode: 'reference', references: { field: 'reference_image_urls', required: false }, referenceVideo: null })
  })

  it('lists no reference model that has nowhere to put a reference', () => {
    for (const offer of videos.filter((candidate) => candidate.mode === 'reference')) {
      expect(Boolean(offer.references || offer.referenceVideo || offer.firstFrame), offer.service).toBe(true)
    }
    // Named for references, and its seller lists fields with none for a picture or a video among them.
    const sellers = JSON.parse(JSON.stringify(SAMPLE_SELLERS).replaceAll('"image_urls"', '"seed"')) as typeof SAMPLE_SELLERS
    expect(videoGenOffers(sellers).find((offer) => offer.service === 'example/kling-video/v3/standard/reference-to-video')).toBeUndefined()
  })

  it('lists every model that works on a source video under what it does, paid by that video', () => {
    const modes = Object.fromEntries(videos.filter((offer) => offer.sourceVideo).map((offer) => [offer.service, offer.mode]))
    expect(modes).toEqual({
      'happywan-video-to-video': 'edit',
      'example/seedance-2/video-edit': 'edit',
      'happywan-extend-video': 'extend',
      'topaz-video-upscale': 'upscale',
      'example/sync/lipsync-2': 'lipsync',
    })
    for (const service of Object.keys(modes)) expect(video(service), service).toMatchObject({ sourceVideo: { field: 'video_url', required: true }, lengthFrom: 'video' })
    // An extension lists the lengths it takes; an edit lists none, and the studio's guess does not bind a source.
    expect(video('happywan-extend-video')).toMatchObject({ durations: [2, 3, 4, 5, 6, 7, 8], durationsListed: true })
    expect(video('happywan-video-to-video')).toMatchObject({ durationsListed: false })
  })

  it('gives an upscaler no prompt whatever its seller lists, and reads its tiers as factors', () => {
    const upscale = video('topaz-video-upscale')!
    expect(upscale.fields).toContain('prompt')
    expect(upscale).toMatchObject({ takesPrompt: false, resolutions: ['2x', '4x'], sound: null, firstFrame: null })
    expect(scalesBy(upscale)).toBe(true)
    expect(scalesBy(video('happywan-video-to-video')!)).toBe(false)
  })

  it('reads lip sync from fields alone: a video and a sound, no prompt, and no length of its own', () => {
    expect(video('example/sync/lipsync-2')).toMatchObject({ mode: 'lipsync', takesPrompt: false, sound: { field: 'audio_url', required: true }, lengthFrom: 'video' })
  })

  it('lists a talking picture as lip sync, as long as its sound', () => {
    expect(video('example-avatar-1')).toMatchObject({
      mode: 'lipsync',
      takesPrompt: false,
      sourceVideo: null,
      firstFrame: { field: 'image_url', required: true },
      sound: { field: 'audio_url', required: true },
      lengthFrom: 'sound',
    })
  })

  it('names the field reference pictures travel in: the seller’s, or Venice’s own', () => {
    expect(video('pixverse-v7-reference-to-video')).toMatchObject({ mode: 'reference', references: { field: 'reference_image_urls', required: true, max: MAX_VIDEO_REFERENCES }, lengthFrom: 'choice' })
    expect(video('example/kling-video/v3/standard/reference-to-video')).toMatchObject({ mode: 'reference', references: { field: 'image_urls', required: false, max: MAX_VIDEO_REFERENCES }, firstFrame: null })
  })

  it('gives a model its known limit of reference pictures, and any other the studio’s own', () => {
    expect(videoReferenceLimit('seedance-2-0-reference-to-video-basic')).toBe(9)
    expect(videoReferenceLimit('seedance-2-0-fast-reference-to-video-basic')).toBe(9)
    expect(videoReferenceLimit('seedance-2-5-reference-to-video-basic')).toBe(30)
    expect(videoReferenceLimit('seedance-2-5-flash-reference-to-video-basic')).toBe(10)
    expect(videoReferenceLimit('minimax-h3-reference-to-video')).toBe(9)
    expect(videoReferenceLimit('minimax-h3-max-reference-to-video')).toBe(9)
    expect(videoReferenceLimit('happyhorse-1-1-reference-to-video')).toBe(9)
    expect(videoReferenceLimit('gemini-omni-flash-1-1-reference-to-video')).toBe(7)
    expect(videoReferenceLimit('wan-2-7-reference-to-video')).toBe(4)
    // A provider path in front, and dots for dashes.
    expect(videoReferenceLimit('fal-ai/seedance-2.5-reference-to-video')).toBe(30)
    // The limit travels with the offer, so the page and the request both hold to it.
    const renamed = (JSON.parse(JSON.stringify(SAMPLE_SNAPSHOT).replaceAll('pixverse-v7-reference-to-video', 'seedance-2-0-reference-to-video-basic')) as typeof SAMPLE_SNAPSHOT).map(sellerSummaryFromMetadata)
    expect(videoGenOffers(renamed).find((offer) => offer.service === 'seedance-2-0-reference-to-video-basic')?.references).toMatchObject({ field: 'reference_image_urls', max: 9 })
    // Not known: a later version, another family, a model that is not a reference model.
    expect(videoReferenceLimit('seedance-2-6-reference-to-video-basic')).toBe(MAX_VIDEO_REFERENCES)
    expect(videoReferenceLimit('pixverse-v7-reference-to-video')).toBe(MAX_VIDEO_REFERENCES)
    expect(videoReferenceLimit('minimax-h3-hyper-reference-to-video')).toBe(MAX_VIDEO_REFERENCES)
    expect(videoReferenceLimit('seedance-2-0-text-to-video')).toBe(MAX_VIDEO_REFERENCES)
  })

  it('offers a place for a reference video only where the seller prices one', () => {
    expect(video('pixverse-v7-reference-to-video')!.referenceVideo).toEqual({ field: 'reference_video_urls', required: false })
    expect(video('example-guide-reference-to-video')!.referenceVideo).toBeNull()
  })

  it('reads a seller that says what its model takes', () => {
    expect(video('seedance-2-0-text-to-video')).toMatchObject({
      protocol: 'venice-video',
      resolutions: ['480p', '720p'],
      durations: [5, 10],
      durationsListed: true,
      aspectRatios: ['16:9', '9:16', '1:1'],
      firstFrame: null,
      lastFrameField: null,
      audioField: 'audio',
    })
    // "adaptive" is not a ratio that can be sent: the frame decides.
    expect(video('seedance-2-0-image-to-video')).toMatchObject({
      aspectRatios: [],
      firstFrame: { field: 'image_url', required: true },
      lastFrameField: 'end_image_url',
    })
  })

  it('reads the hints of a seller that only lists fields', () => {
    expect(video('example/kling-video/v3/standard/text-to-video')).toMatchObject({
      protocol: 'fal-video',
      peerId: SAMPLE_SELLER_TWO,
      resolutions: [],
      durations: [5, 10],
      durationsListed: false,
      // It lists the field but no ratios, so none may be sent.
      aspectRatios: [],
      firstFrame: null,
      audioField: 'generate_audio',
    })
    expect(video('example/kling-video/v3/standard/image-to-video')).toMatchObject({
      firstFrame: { field: 'start_image_url', required: true },
      lastFrameField: 'end_image_url',
    })
  })
})

describe('pricing a request', () => {
  it('prices one picture with the SDK’s own billing code', () => {
    const offer = image('flux-2-pro')!
    expect(priceRequest(offer, imageRequest(offer, { prompt: 'an ant', size: '1024x1024', format: 'jpeg' }))).toEqual({ ok: true, usdc: 30_000n })
  })

  it('prices a free model at zero instead of refusing it', () => {
    const offer = image('z-image-turbo')!
    expect(priceRequest(offer, imageRequest(offer, { prompt: 'an ant', size: '1024x1024', format: 'jpeg' }))).toEqual({ ok: true, usdc: 0n })
  })

  it('refuses a request no price covers', () => {
    const offer = { ...image('flux-2-pro')!, unitModel: { version: 1, components: [{ unit: 'output_images', priceUsd: 0.03, match: { quality: 'high' } }] } as UnitModel }
    expect(priceRequest(offer, imageRequest(offer, { prompt: 'an ant', size: '1024x1024', format: 'jpeg' }))).toEqual({
      ok: false,
      reason: 'The seller lists no price for these settings',
    })
  })
})

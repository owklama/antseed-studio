import { describe, expect, it } from 'vitest'
import {
  FAMILY_RULES,
  collapseFamilies,
  familyBullets,
  familyLine,
  familyOf,
  type ModelKind,
  type NetworkModel,
} from './modelFamilies'

function model(kind: ModelKind, id: string, patch: Partial<NetworkModel> = {}): NetworkModel {
  return { kind, id, sellers: 1, inputs: [], resolutions: [], maxSeconds: null, ...patch }
}
const video = (id: string, patch: Partial<NetworkModel> = {}) => model('video', id, patch)
const image = (id: string, patch: Partial<NetworkModel> = {}) => model('image', id, patch)

/** One real id from the network for every family, as the catalog spelled it on 25 December 2026. */
const ONE_OF_EACH: Record<string, NetworkModel> = {
  'Seedance 2.6': video('bytedance/seedance-2.6/text-to-video'),
  'Seedance 2.5': video('seedance-2-5-flash-image-to-video-basic'),
  'Seedance 2.0': video('seedance2_fast'),
  HappyWan: video('alibaba/happywan-prime/image-to-video'),
  'Wan 3.0': video('alibaba/wan-3.0/text-to-video'),
  'Kling 4': video('kling-v4-text-to-video'),
  'Kling 3': video('fal-ai/kling-video/v3/pro/text-to-video'),
  'MiniMax H3': video('minimax/h3-max/image-to-video'),
  'Veo 3.1': video('fal-ai/veo3.1/fast'),
  'Grok Imagine Video': video('xai/grok-imagine-video/v1.5/text-to-video'),
  'Gemini Omni Flash': video('google/gemini-omni-flash/v1.1/text-to-video'),
  'MAGI-2': video('magi-2-text-to-video'),
  'GPT Image 2.6': image('gpt-image-2.6-sunburst'),
  'GPT Image 2.5': image('gpt-image-2-5-flare'),
  'GPT Image 2': image('openai/gpt-image-2'),
  'Nano Banana 3': image('nano-banana-3'),
  'Nano Banana Pro': image('fal-ai/nano-banana-pro'),
  'Nano Banana 2': image('nano-banana-2-1'),
  'Seedream 5.5': image('bytedance/seedream/v5.5/text-to-image'),
  'Seedream 5': image('seedream-v5-pro'),
  'FLUX 3': image('flux-3-image'),
  'FLUX 2': image('fal-ai/flux-2-pro'),
  'Qwen Image 3': image('qwen-image-3-pro'),
  'Qwen Image 2': image('qwen-image-2-1-turbo'),
  'Z-Image Turbo': image('z-image-turbo'),
  'Hunyuan Image 3': image('hunyuan-image-v3'),
  'Ideogram 4.6': image('ideogram-v4-6'),
  'Ideogram 4.5': image('ideogram-v4-5-edit'),
  'Grok Imagine Image': image('grok-imagine-image-2-0'),
  'Krea 2': image('krea-v2-large'),
  'MiniMax H3 Image': image('minimax-h3-image'),
  'Muse Image': image('muse-image'),
}

describe('FAMILY_RULES', () => {
  it('claims at least one real id for every family, and for the right one', () => {
    expect(Object.keys(ONE_OF_EACH).sort()).toEqual(FAMILY_RULES.map((rule) => rule.name).sort())
    for (const [name, example] of Object.entries(ONE_OF_EACH)) {
      expect(familyOf(example)?.name, example.id).toBe(name)
    }
  })

  it('names each family once', () => {
    const names = FAMILY_RULES.map((rule) => rule.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('gives every family a monogram of one or two letters', () => {
    for (const rule of FAMILY_RULES) expect(rule.monogram, rule.name).toMatch(/^[A-Z][a-z0-9]?$/)
  })
})

describe('familyOf', () => {
  const nameOf = (candidate: NetworkModel) => familyOf(candidate)?.name ?? null

  it('tells the versions of one maker apart, however the id spells them', () => {
    expect(nameOf(video('seedance-2-6-flash-text-to-video-basic'))).toBe('Seedance 2.6')
    expect(nameOf(video('seedance2_5_flash'))).toBe('Seedance 2.5')
    expect(nameOf(video('bytedance/seedance-2.0/mini/text-to-video'))).toBe('Seedance 2.0')
    expect(nameOf(video('seedance2'))).toBe('Seedance 2.0')
    expect(nameOf(image('gpt-image-2-6-flare'))).toBe('GPT Image 2.6')
    expect(nameOf(image('gpt-image-2.5'))).toBe('GPT Image 2.5')
    expect(nameOf(image('gpt-image-2-edit'))).toBe('GPT Image 2')
    expect(nameOf(image('venice-seedream-v5-5-edit'))).toBe('Seedream 5.5')
    expect(nameOf(image('bytedance/seedream/v5/flash/text-to-image'))).toBe('Seedream 5')
  })

  it('does not let a wider family take a narrower one\'s ids', () => {
    expect(nameOf(video('happywan-text-to-video'))).toBe('HappyWan')
    expect(nameOf(video('wan3_prime'))).toBe('Wan 3.0')
    expect(nameOf(video('kling/v4/text-to-video'))).toBe('Kling 4')
    expect(nameOf(video('kling-video-v4-text-to-video'))).toBe('Kling 4')
    expect(nameOf(video('kling3.0_standard'))).toBe('Kling 3')
  })

  it('leaves out models that are not one of the listed families', () => {
    // A preview of the next Kling, an older Kling line, older versions, and other makers.
    for (const id of ['kling-v4-5-preview-text-to-video', 'kling/v4.5-preview/image-to-video', 'kling-o3-pro-text-to-video']) {
      expect(nameOf(video(id)), id).toBeNull()
    }
    expect(nameOf(video('wan-2-7-image-to-video'))).toBeNull()
    expect(nameOf(video('ltx-2-v2-3-fast-text-to-video'))).toBeNull()
    expect(nameOf(image('gpt-image-1-5'))).toBeNull()
    expect(nameOf(image('qwen-image'))).toBeNull()
    expect(nameOf(image('seedream-v4'))).toBeNull()
  })

  it('keeps video and image families apart when their ids look alike', () => {
    expect(nameOf(video('grok-imagine-video'))).toBe('Grok Imagine Video')
    expect(nameOf(image('grok-imagine-image'))).toBe('Grok Imagine Image')
    expect(nameOf(image('flux-3-image'))).toBe('FLUX 3')
    expect(nameOf(video('flux-3-text-to-video'))).toBeNull()
    expect(nameOf(image('kling-v4-text-to-image'))).toBeNull()
  })
})

describe('collapseFamilies', () => {
  const CATALOG = [
    video('wan-3-0-text-to-video', { sellers: 2, resolutions: ['720p', '1080p'], maxSeconds: 30 }),
    video('bytedance/seedance-2.5/text-to-video', {
      sellers: 9,
      inputs: ['first_frame', 'last_frame', 'reference_image'],
      resolutions: ['480p', '720p', '1080p', '4k'],
      maxSeconds: 30,
    }),
    video('seedance-2-5-reference-to-video-basic', {
      sellers: 5,
      inputs: ['audio', 'first_frame', 'reference_image'],
      resolutions: ['720p'],
      maxSeconds: 12,
    }),
    video('alibaba/wan-3.0/image-to-video', { sellers: 7, inputs: ['first_frame'], resolutions: ['480p'], maxSeconds: 15 }),
    video('veo3.1-fast-image-to-video', { sellers: 7, inputs: ['first_frame'], resolutions: ['2160p'], maxSeconds: 8 }),
    video('some-other-model', { sellers: 40 }),
    image('z-image-turbo', { sellers: 5, inputs: ['text'] }),
    image('nano-banana-pro', { sellers: 8, inputs: ['image', 'text'] }),
  ]
  const families = collapseFamilies(CATALOG)
  const named = (name: string) => families.find((family) => family.name === name)!

  it('makes one family of many ids and leaves out what is not listed', () => {
    expect(families.map((family) => family.name)).toEqual([
      'Seedance 2.5',
      'Nano Banana Pro',
      'Wan 3.0',
      'Veo 3.1',
      'Z-Image Turbo',
    ])
  })

  it('puts the most offered first: by its widest id, then by all its offers together', () => {
    // Wan 3.0 and Veo 3.1 are each offered by 7 at most; Wan has more offers in all.
    const order = families.map((family) => family.name)
    expect(order.indexOf('Wan 3.0')).toBeLessThan(order.indexOf('Veo 3.1'))
    expect(order[0]).toBe('Seedance 2.5')
  })

  it('says what a family can do if any of its models can', () => {
    expect(named('Seedance 2.5')).toMatchObject({
      kind: 'video',
      fromText: true,
      fromImage: true,
      firstAndLastFrame: true,
      referenceImages: true,
      audioInput: true,
      maxSeconds: 30,
      topResolution: '4K',
    })
    expect(named('Wan 3.0')).toMatchObject({ firstAndLastFrame: false, referenceImages: false, maxSeconds: 30, topResolution: '1080p' })
  })

  it('knows a family that only starts from a picture, and reads 2160p as 4K', () => {
    expect(named('Veo 3.1')).toMatchObject({ fromText: false, fromImage: true, topResolution: '4K', maxSeconds: 8 })
  })

  it('reads an image family\'s inputs: every one takes a prompt, some also take a picture', () => {
    expect(named('Z-Image Turbo')).toMatchObject({ kind: 'image', fromText: true, fromImage: false, maxSeconds: null, topResolution: null })
    expect(named('Nano Banana Pro')).toMatchObject({ fromText: true, fromImage: true })
  })

  it('carries nothing about sellers or prices', () => {
    for (const family of families) {
      expect(Object.keys(family).sort()).toEqual([
        'audioInput',
        'firstAndLastFrame',
        'fromImage',
        'fromText',
        'kind',
        'maxSeconds',
        'monogram',
        'name',
        'referenceImages',
        'topResolution',
      ])
    }
  })

  it('has nothing to list for an empty catalog', () => {
    expect(collapseFamilies([])).toEqual([])
  })

  describe('what the card says', () => {
    it('writes one plain line for a video family', () => {
      expect(familyLine(named('Seedance 2.5'))).toBe('Text or image to video, up to 30 seconds.')
      expect(familyLine(named('Veo 3.1'))).toBe('Image to video, up to 8 seconds.')
      expect(familyLine({ ...named('Wan 3.0'), fromImage: false, maxSeconds: 1 })).toBe('Text to video, up to 1 second.')
      expect(familyLine({ ...named('Wan 3.0'), maxSeconds: null })).toBe('Text or image to video.')
    })

    it('writes one plain line for an image family', () => {
      expect(familyLine(named('Z-Image Turbo'))).toBe('Makes an image from a prompt.')
      expect(familyLine(named('Nano Banana Pro'))).toBe('Makes an image from a prompt, or changes one you give it.')
    })

    it('lists capabilities only, three at most', () => {
      expect(familyBullets(named('Seedance 2.5')).map((bullet) => bullet.text)).toEqual([
        'First and last frame',
        'Reference images',
        'Audio input',
      ])
      expect(familyBullets(named('Wan 3.0')).map((bullet) => bullet.text)).toEqual(['Up to 1080p'])
      expect(familyBullets(named('Veo 3.1')).map((bullet) => bullet.text)).toEqual(['Up to 4K'])
      expect(familyBullets(named('Z-Image Turbo')).map((bullet) => bullet.text)).toEqual(['Text to image'])
      expect(familyBullets(named('Nano Banana Pro')).map((bullet) => bullet.text)).toEqual([
        'Text to image',
        'Edits an image you give it',
      ])
    })
  })
})

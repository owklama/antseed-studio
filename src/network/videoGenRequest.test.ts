import { describe, expect, it } from 'vitest'
import { SAMPLE_SELLERS } from './fixtures/generationSellers.ts'
import { videoGenOffers } from './generationOffers.ts'
import { MAX_MEDIA_CHARACTERS, durationText, paidSeconds, quoteVideoGen, videoGenBody, videoGenRequest, type VideoGenInput } from './videoGenRequest.ts'

const offers = videoGenOffers(SAMPLE_SELLERS)
const offer = (service: string) => offers.find((candidate) => candidate.service === service)!
const TEXT = 'seedance-2-0-text-to-video'
const FRAMES = 'seedance-2-0-image-to-video'
const FAL_TEXT = 'example/kling-video/v3/standard/text-to-video'
const FAL_FRAMES = 'example/kling-video/v3/standard/image-to-video'
const FRAME = 'data:image/jpeg;base64,/9j/4AAQ'
const input: VideoGenInput = { prompt: ' an ant crosses a leaf ', seconds: 5, resolution: '480p', aspectRatio: '16:9', firstFrame: null, lastFrame: null, sound: true }

describe('the create request', () => {
  it('writes the length the way each protocol takes it', () => {
    expect(durationText('venice-video', 5)).toBe('5s')
    expect(durationText('fal-video', 5)).toBe('5')
    expect(() => durationText('fal-video', 0)).toThrow()
    expect(() => durationText('venice-video', 2.5)).toThrow()
  })

  it('sends a Venice text-to-video with its resolution and a listed ratio', () => {
    expect(videoGenBody(offer(TEXT), input)).toEqual({ model: TEXT, prompt: 'an ant crosses a leaf', duration: '5s', resolution: '480p', aspect_ratio: '16:9' })
    expect(videoGenRequest(offer(TEXT), input)).toMatchObject({ method: 'POST', path: '/api/v1/video/queue', provider: 'venice-video', headers: { 'content-type': 'application/json' } })
  })

  it('sends frames under the seller’s own field names', () => {
    expect(videoGenBody(offer(FRAMES), { ...input, aspectRatio: '', firstFrame: FRAME, lastFrame: `${FRAME}Z` })).toEqual({
      model: FRAMES,
      prompt: 'an ant crosses a leaf',
      duration: '5s',
      image_url: FRAME,
      end_image_url: `${FRAME}Z`,
      resolution: '480p',
    })
    expect(videoGenBody(offer(FAL_FRAMES), { ...input, resolution: '', aspectRatio: '', firstFrame: FRAME })).toEqual({
      model: FAL_FRAMES,
      prompt: 'an ant crosses a leaf',
      duration: '5',
      start_image_url: FRAME,
    })
    expect(videoGenRequest(offer(FAL_FRAMES), { ...input, resolution: '', aspectRatio: '', firstFrame: FRAME }).path).toBe('/fal/v1/video/queue')
  })

  it('never sends a ratio the seller does not list', () => {
    expect(videoGenBody(offer(FAL_TEXT), { ...input, resolution: '' })).not.toHaveProperty('aspect_ratio')
    expect(videoGenBody(offer(TEXT), { ...input, aspectRatio: '21:9' })).not.toHaveProperty('aspect_ratio')
  })

  it('only ever turns sound off, under the seller’s own switch', () => {
    expect(videoGenBody(offer(TEXT), input)).not.toHaveProperty('audio')
    expect(videoGenBody(offer(TEXT), { ...input, sound: false })).toMatchObject({ audio: false })
    expect(videoGenBody(offer(FAL_TEXT), { ...input, resolution: '', sound: false })).toMatchObject({ generate_audio: false })
  })

  it('drops a frame the model has no field for', () => {
    expect(videoGenBody(offer(TEXT), { ...input, firstFrame: FRAME })).not.toHaveProperty('image_url')
  })
})

describe('quoting a video', () => {
  it('prices seconds at the chosen resolution', () => {
    expect(quoteVideoGen(offer(TEXT), input)).toEqual({ ok: true, usdc: 150_000n })
    expect(quoteVideoGen(offer(TEXT), { ...input, seconds: 10, resolution: '720p' })).toEqual({ ok: true, usdc: 600_000n })
  })

  it('prices a fal seller that lists no resolutions', () => {
    expect(quoteVideoGen(offer(FAL_TEXT), { ...input, resolution: '', aspectRatio: '' })).toEqual({ ok: true, usdc: 250_000n })
    expect(quoteVideoGen(offer(FAL_FRAMES), { ...input, resolution: '', aspectRatio: '', firstFrame: FRAME, seconds: 10 })).toEqual({ ok: true, usdc: 550_000n })
  })

  it('refuses a missing prompt and an overlong one', () => {
    expect(quoteVideoGen(offer(TEXT), { ...input, prompt: ' ' })).toEqual({ ok: false, reason: 'Describe the video first' })
    expect(quoteVideoGen(offer(TEXT), { ...input, prompt: `  ${'a'.repeat(4000)}  ` }).ok).toBe(true)
    expect(quoteVideoGen(offer(TEXT), { ...input, prompt: 'a'.repeat(4001) })).toEqual({ ok: false, reason: 'Keep the prompt under 4000 characters' })
  })

  it('refuses frames the model cannot use, and a model without the frame it needs', () => {
    expect(quoteVideoGen(offer(FRAMES), { ...input, aspectRatio: '' })).toEqual({ ok: false, reason: 'This model starts from a picture. Add a first frame' })
    expect(quoteVideoGen(offer(TEXT), { ...input, firstFrame: FRAME })).toEqual({ ok: false, reason: 'This model takes no first frame. Remove it or choose another model' })
    expect(quoteVideoGen(offer(FRAMES), { ...input, aspectRatio: '', lastFrame: FRAME })).toEqual({ ok: false, reason: 'This model starts from a picture. Add a first frame' })
    expect(quoteVideoGen(offer(TEXT), { ...input, lastFrame: FRAME })).toEqual({ ok: false, reason: 'A last frame needs a first frame' })
    const noLast = { ...offer(FRAMES), lastFrameField: null }
    expect(quoteVideoGen(noLast, { ...input, aspectRatio: '', firstFrame: FRAME, lastFrame: FRAME })).toEqual({
      ok: false,
      reason: 'This model takes no last frame. Remove it or choose another model',
    })
  })

  it('refuses a length, a resolution or a shape the seller does not list', () => {
    expect(quoteVideoGen(offer(TEXT), { ...input, seconds: 7 })).toEqual({ ok: false, reason: 'This model makes 5 to 10 seconds' })
    expect(quoteVideoGen(offer(TEXT), { ...input, resolution: '1080p' })).toEqual({ ok: false, reason: 'Choose one of the seller’s resolutions: 480p, 720p'.replace('’', "'") })
    expect(quoteVideoGen(offer(TEXT), { ...input, aspectRatio: '21:9' })).toEqual({ ok: false, reason: 'Choose one of the listed shapes' })
  })

  it('refuses a video above the limit', () => {
    const veo = offer('veo-3-1-text-to-video')
    const asked = { ...input, seconds: 8, resolution: '1080p', aspectRatio: '' }
    // 8 s at $0.40 a second is 3.20 USDC: under the limit.
    expect(quoteVideoGen(veo, asked)).toEqual({ ok: true, usdc: 3_200_000n })
    const dear = { ...veo, unitModel: { version: 1, components: [{ unit: 'video_seconds', priceUsd: 0.7 }] } } as typeof veo
    expect(quoteVideoGen(dear, asked)).toEqual({ ok: false, reason: 'This is above the 5.00 USDC limit for one generation' })
  })
})

describe('reference pictures', () => {
  const taking = { ...offer(TEXT), references: { field: 'reference_image_urls', max: 4, required: false } }

  it('sends none to a model that takes none, and says so in the quote', () => {
    expect(offer(TEXT).references).toBeNull()
    expect(videoGenBody(offer(TEXT), { ...input, references: [FRAME] })).not.toHaveProperty('reference_image_urls')
    expect(quoteVideoGen(offer(TEXT), { ...input, references: [FRAME] })).toEqual({ ok: false, reason: 'This model takes no reference picture. Remove it or choose another model' })
  })

  it('sends them as a list under the field the seller names, up to the limit', () => {
    expect(videoGenBody(taking, { ...input, references: [FRAME, `${FRAME}Z`] }).reference_image_urls).toEqual([FRAME, `${FRAME}Z`])
    expect(videoGenBody(taking, input)).not.toHaveProperty('reference_image_urls')
    const many = Array.from({ length: 5 }, () => FRAME)
    expect(quoteVideoGen(taking, { ...input, references: many })).toEqual({ ok: false, reason: 'This model takes up to 4 reference pictures' })
    // A field named for one picture takes the picture itself, not a list.
    const one = { ...taking, references: { field: 'reference_image_url', max: 1, required: false } }
    expect(videoGenBody(one, { ...input, references: [FRAME] }).reference_image_url).toBe(FRAME)
  })

  it('asks for one where the model cannot run without', () => {
    const needing = { ...taking, references: { ...taking.references, required: true } }
    expect(quoteVideoGen(needing, input)).toEqual({ ok: false, reason: 'This model works from a reference picture. Add one' })
  })

  it('prices a video with references as it does one without', () => {
    expect(quoteVideoGen(taking, { ...input, references: [FRAME] })).toEqual(quoteVideoGen(taking, input))
  })
})

const EDIT = 'happywan-video-to-video'
const EXTEND = 'happywan-extend-video'
const UPSCALE = 'topaz-video-upscale'
const REFERENCE = 'pixverse-v7-reference-to-video'
const GUIDE = 'example-guide-reference-to-video'
const AVATAR = 'example-avatar-1'
const FAL_LIPSYNC = 'example/sync/lipsync-2'
const FAL_REFERENCE = 'example/kling-video/v3/standard/reference-to-video'
const VIDEO = 'data:video/mp4;base64,AAAAGGZ0eXA'
const SOUND = 'data:audio/wav;base64,UklGRg'
const clip = (seconds: number) => ({ dataUrl: VIDEO, seconds })
const voice = (seconds: number) => ({ dataUrl: SOUND, seconds })
const on720: VideoGenInput = { ...input, prompt: 'make it night', resolution: '720p', aspectRatio: '' }

describe('a request that carries more than frames', () => {
  it('sends an edit with its source inline, paid by the source’s length and not by the length cell', () => {
    const edit = { ...on720, seconds: 5, sourceVideo: clip(7) }
    expect(paidSeconds(offer(EDIT), edit)).toBe(7)
    expect(videoGenBody(offer(EDIT), edit)).toEqual({ model: EDIT, prompt: 'make it night', duration: '7s', video_url: VIDEO, resolution: '720p' })
    expect(quoteVideoGen(offer(EDIT), edit)).toEqual({ ok: true, usdc: 455_000n })
  })

  it('asks for the video, then for the words', () => {
    expect(quoteVideoGen(offer(EDIT), on720)).toEqual({ ok: false, reason: 'Add the video to edit' })
    expect(quoteVideoGen(offer(EDIT), { ...on720, prompt: ' ', sourceVideo: clip(7) })).toEqual({ ok: false, reason: 'Describe the change first' })
    expect(quoteVideoGen(offer(EXTEND), { ...on720, prompt: '', sourceVideo: clip(5) })).toEqual({ ok: false, reason: 'Describe what happens next first' })
  })

  it('holds a source to the lengths a seller lists, and to none where it lists none', () => {
    expect(quoteVideoGen(offer(EXTEND), { ...on720, sourceVideo: clip(5) })).toEqual({ ok: true, usdc: 225_000n })
    expect(quoteVideoGen(offer(EXTEND), { ...on720, sourceVideo: clip(12) })).toEqual({ ok: false, reason: 'This model takes 2 to 8 seconds, and the video is 12' })
    // The edit model lists no lengths: 5 and 10 are only the studio's guess for a chosen length.
    expect(quoteVideoGen(offer(EDIT), { ...on720, sourceVideo: clip(12) }).ok).toBe(true)
  })

  it('sends an upscale with no prompt and its tier as a factor, at one price whatever the length', () => {
    const upscale = { ...on720, prompt: 'ignored', resolution: '4x', sourceVideo: clip(9) }
    expect(videoGenBody(offer(UPSCALE), upscale)).toEqual({ model: UPSCALE, duration: '9s', video_url: VIDEO, upscale_factor: 4 })
    expect(quoteVideoGen(offer(UPSCALE), upscale)).toEqual({ ok: true, usdc: 44_000n })
    expect(quoteVideoGen(offer(UPSCALE), { ...upscale, prompt: '', sourceVideo: clip(2) })).toEqual({ ok: true, usdc: 44_000n })
    expect(quoteVideoGen(offer(UPSCALE), { ...upscale, resolution: '720p' })).toEqual({ ok: false, reason: "Choose one of the seller's resolutions: 2x, 4x" })
  })

  it('sends reference pictures as a list under the seller’s field, and a reference video as a list of one', () => {
    const guided = { ...on720, seconds: 5, aspectRatio: '16:9', references: [FRAME, `${FRAME}Z`] }
    expect(videoGenBody(offer(REFERENCE), guided)).toEqual({ model: REFERENCE, prompt: 'make it night', duration: '5s', reference_image_urls: [FRAME, `${FRAME}Z`], resolution: '720p', aspect_ratio: '16:9' })
    expect(videoGenBody(offer(REFERENCE), { ...guided, referenceVideo: VIDEO })).toMatchObject({ reference_video_urls: [VIDEO], duration: '5s' })
    expect(videoGenBody(offer(FAL_REFERENCE), { ...guided, resolution: '' })).toMatchObject({ image_urls: [FRAME, `${FRAME}Z`], duration: '5' })
  })

  it('prices a reference video at the seller’s price for one', () => {
    const guided = { ...on720, seconds: 5, references: [FRAME] }
    expect(quoteVideoGen(offer(REFERENCE), guided)).toEqual({ ok: true, usdc: 400_000n })
    expect(quoteVideoGen(offer(REFERENCE), { ...guided, referenceVideo: VIDEO })).toEqual({ ok: true, usdc: 600_000n })
  })

  it('asks for the reference a model needs, and refuses what it has no place for', () => {
    expect(quoteVideoGen(offer(REFERENCE), { ...on720, seconds: 5 })).toEqual({ ok: false, reason: 'This model works from a reference picture. Add one' })
    expect(quoteVideoGen(offer(FAL_REFERENCE), { ...on720, resolution: '' })).toEqual({ ok: false, reason: 'Add a reference: a picture or a video to guide the clip' })
    expect(quoteVideoGen(offer(GUIDE), { ...on720, references: [FRAME], referenceVideo: VIDEO })).toEqual({ ok: false, reason: 'This model takes no reference video. Remove it or choose another model' })
    expect(quoteVideoGen(offer(REFERENCE), { ...on720, seconds: 5, references: [FRAME, FRAME, FRAME, FRAME, FRAME] })).toEqual({ ok: false, reason: 'This model takes up to 4 reference pictures' })
    expect(quoteVideoGen(offer(TEXT), { ...input, references: [FRAME] })).toEqual({ ok: false, reason: 'This model takes no reference picture. Remove it or choose another model' })
    expect(quoteVideoGen(offer(TEXT), { ...input, sourceVideo: clip(5) })).toEqual({ ok: false, reason: 'This model takes no source video. Remove it or choose another model' })
  })

  it('makes a talking picture as long as its sound, with no prompt needed', () => {
    const talking = { ...on720, prompt: '', firstFrame: FRAME, soundTrack: voice(4) }
    expect(videoGenBody(offer(AVATAR), talking)).toEqual({ model: AVATAR, duration: '4s', audio_url: SOUND, image_url: FRAME, resolution: '720p' })
    expect(quoteVideoGen(offer(AVATAR), talking)).toEqual({ ok: true, usdc: 360_000n })
    expect(quoteVideoGen(offer(AVATAR), { ...talking, firstFrame: null })).toEqual({ ok: false, reason: 'Add a picture of who speaks, as the first frame' })
    expect(quoteVideoGen(offer(AVATAR), { ...talking, soundTrack: null })).toEqual({ ok: false, reason: 'Add the sound to follow: an MP3 or WAV file' })
  })

  it('lip syncs a video for the video’s length', () => {
    const synced = { ...on720, prompt: '', resolution: '', sourceVideo: clip(6), soundTrack: voice(4) }
    expect(videoGenBody(offer(FAL_LIPSYNC), synced)).toEqual({ model: FAL_LIPSYNC, duration: '6', video_url: VIDEO, audio_url: SOUND })
    expect(quoteVideoGen(offer(FAL_LIPSYNC), synced)).toEqual({ ok: true, usdc: 300_000n })
    expect(quoteVideoGen(offer(FAL_LIPSYNC), { ...synced, sourceVideo: null })).toEqual({ ok: false, reason: 'Add the video to lip sync' })
  })

  it('refuses files that would not fit in one request, before pricing anything', () => {
    const huge = { dataUrl: `${VIDEO}${'A'.repeat(MAX_MEDIA_CHARACTERS)}`, seconds: 7 }
    expect(quoteVideoGen(offer(EDIT), { ...on720, sourceVideo: huge })).toEqual({ ok: false, reason: 'These files are too large together for one request (about 24 MB in all). Use smaller ones' })
  })

  it('keeps a request from a prompt or frames exactly as it was', () => {
    expect(videoGenBody(offer(TEXT), { ...input, sourceVideo: null, referenceVideo: null, references: [], soundTrack: null })).toEqual(videoGenBody(offer(TEXT), input))
    expect(paidSeconds(offer(TEXT), input)).toBe(5)
  })
})

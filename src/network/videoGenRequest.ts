/**
 * The create request of one video from the Video page, exactly as a seller
 * takes it. The status checks and the download are the same as for an edit
 * and stay in `videoRequest.ts`; only the create differs: the frames, and
 * whatever else the model takes (a source video, references, a sound track),
 * travel under the names the seller's upstream uses.
 * Pure, so the same builder serves the quote, the real request and the tests.
 */
import type { RequestInput } from '@antseed/web-sdk'
import { ABOVE_CAP, priceRequest, type VideoGenOffer } from './generationOffers.ts'
import { upscaleFactor, type VideoProtocol } from './videoRequest.ts'
import { MAX_GENERATION_USDC } from './config.ts'
import { VIDEO_PROTOCOL_TRAITS } from './protocols.ts'

export const MAX_VIDEO_PROMPT_CHARACTERS = 4000

export interface VideoGenInput {
  prompt: string
  /** Whole seconds, one of the offer's lengths. */
  seconds: number
  /** One the seller lists, in its spelling. Empty when it lists none. */
  resolution: string
  /** `16:9`, or empty to send none: then the model, or the first frame, decides. */
  aspectRatio: string
  /** `data:image/…;base64,…` of the first frame, or null for text alone. */
  firstFrame: string | null
  lastFrame: string | null
  /** False asks for a silent video. True sends nothing: most models make sound by default and fail a job that sets it. */
  sound: boolean
  /** The video to change, continue or enlarge: a regular MP4 as a data URL, and its length as a seller measures it. */
  sourceVideo?: TimedMedia | null
  /** `data:video/mp4;base64,…` of a video that only guides the clip. */
  referenceVideo?: string | null
  /** `data:image/…;base64,…` of each reference picture. */
  references?: readonly string[]
  /** An MP3 or WAV as a data URL, and its length as a seller measures it. */
  soundTrack?: TimedMedia | null
}

export interface TimedMedia {
  dataUrl: string
  /** Whole seconds, rounded down. */
  seconds: number
}

/**
 * The largest request this page builds, as the characters of its media. Venice
 * takes requests up to 32.5 MB (see `source.ts`); the rest is left for the
 * prompt and the field names.
 */
export const MAX_MEDIA_CHARACTERS = 32_000_000

/**
 * The seconds a create is paid by. A model that works on a source video is
 * paid by that video's length, and one that follows a sound track by the
 * sound's: the seller measures the file and refuses a `duration` that is not
 * its length in whole seconds. Anything else is paid by the length chosen.
 */
export function paidSeconds(offer: VideoGenOffer, input: VideoGenInput): number {
  if (offer.sourceVideo && input.sourceVideo) return input.sourceVideo.seconds
  if (offer.lengthFrom === 'sound' && offer.sound && input.soundTrack) return input.soundTrack.seconds
  return input.seconds
}

/** Venice takes `"5s"`, fal the number as a plain string. */
export function durationText(protocol: VideoProtocol, seconds: number): string {
  if (!Number.isSafeInteger(seconds) || seconds < 1) throw new Error('A video is paid by whole seconds, at least one')
  return VIDEO_PROTOCOL_TRAITS[protocol].createDuration(seconds)
}

export function videoGenBody(offer: VideoGenOffer, input: VideoGenInput): Record<string, unknown> {
  const prompt = input.prompt.trim()
  const pictures = offer.references ? (input.references ?? []).slice(0, offer.references.max) : []
  // An upscaler's tiers are how far it enlarges: both upstreams take that as a number, and Venice refuses `resolution` there.
  const factor = offer.mode === 'upscale' ? upscaleFactor(input.resolution) : null
  return {
    model: offer.service,
    ...(offer.takesPrompt && prompt ? { prompt } : {}),
    duration: durationText(offer.protocol, paidSeconds(offer, input)),
    ...(input.sourceVideo && offer.sourceVideo ? { [offer.sourceVideo.field]: input.sourceVideo.dataUrl } : {}),
    ...(input.referenceVideo && offer.referenceVideo ? { [offer.referenceVideo.field]: [input.referenceVideo] } : {}),
    ...(pictures.length > 0 && offer.references ? { [offer.references.field]: offer.references.field.endsWith('s') ? pictures : pictures[0] } : {}),
    ...(input.soundTrack && offer.sound ? { [offer.sound.field]: input.soundTrack.dataUrl } : {}),
    ...(input.firstFrame && offer.firstFrame ? { [offer.firstFrame.field]: input.firstFrame } : {}),
    ...(input.lastFrame && offer.lastFrameField ? { [offer.lastFrameField]: input.lastFrame } : {}),
    ...(factor !== null ? { upscale_factor: factor } : input.resolution ? { resolution: input.resolution } : {}),
    ...(input.aspectRatio && offer.aspectRatios.includes(input.aspectRatio) ? { aspect_ratio: input.aspectRatio } : {}),
    ...(!input.sound && offer.audioField ? { [offer.audioField]: false } : {}),
  }
}

export function videoGenRequest(offer: VideoGenOffer, input: VideoGenInput): RequestInput {
  return {
    method: 'POST',
    path: VIDEO_PROTOCOL_TRAITS[offer.protocol].createPath,
    provider: offer.provider,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(videoGenBody(offer, input)),
  }
}

/** Stand in for the media while quoting: the price depends on the lengths and the settings, not on the files. */
/** Stand-ins for files when a request is only priced: a seller prices by what is asked for, not by the bytes. */
export const STUB_FRAME = 'data:image/jpeg;base64,AAAA'
export const STUB_VIDEO = 'data:video/mp4;base64,AAAA'
export const STUB_SOUND = 'data:audio/mpeg;base64,AAAA'

export type VideoGenQuote = { ok: true; usdc: bigint } | { ok: false; reason: string }

const MODE_VIDEO: Record<VideoGenOffer['mode'], string> = {
  create: 'Add the video this model works on',
  reference: 'Add the video this model works on',
  edit: 'Add the video to edit',
  extend: 'Add the video to extend',
  lipsync: 'Add the video to lip sync',
  upscale: 'Add the video to upscale',
}

/** The first thing the model needs and has not been given, or null. */
function missing(offer: VideoGenOffer, input: VideoGenInput): string | null {
  const references = input.references ?? []
  if (offer.sourceVideo?.required && !input.sourceVideo) return MODE_VIDEO[offer.mode]
  if (offer.firstFrame?.required && !input.firstFrame) return offer.mode === 'lipsync' ? 'Add a picture of who speaks, as the first frame' : 'This model starts from a picture. Add a first frame'
  if (offer.sound?.required && !input.soundTrack) return 'Add the sound to follow: an MP3 or WAV file'
  if (offer.references?.required && references.length === 0) return 'This model works from a reference picture. Add one'
  if (offer.referenceVideo?.required && !input.referenceVideo) return 'This model needs a reference video. Add one'
  // A reference model with nothing to go by is refused by its upstream.
  if (offer.mode === 'reference' && references.length === 0 && !input.referenceVideo && !input.firstFrame) return 'Add a reference: a picture or a video to guide the clip'
  return null
}

/** What this video costs, or the one reason it cannot be asked for. */
export function quoteVideoGen(offer: VideoGenOffer, input: VideoGenInput): VideoGenQuote {
  const references = input.references ?? []
  const needs = missing(offer, input)
  if (needs) return { ok: false, reason: needs }
  // Words are needed wherever the model follows them, except where a sound track says what happens.
  if (offer.takesPrompt && offer.mode !== 'lipsync' && !input.prompt.trim()) {
    return { ok: false, reason: offer.mode === 'edit' ? 'Describe the change first' : offer.mode === 'extend' ? 'Describe what happens next first' : 'Describe the video first' }
  }
  if (input.prompt.trim().length > MAX_VIDEO_PROMPT_CHARACTERS) return { ok: false, reason: `Keep the prompt under ${MAX_VIDEO_PROMPT_CHARACTERS} characters` }
  if (input.firstFrame && !offer.firstFrame) return { ok: false, reason: 'This model takes no first frame. Remove it or choose another model' }
  if (input.lastFrame && !input.firstFrame) return { ok: false, reason: 'A last frame needs a first frame' }
  if (input.lastFrame && !offer.lastFrameField) return { ok: false, reason: 'This model takes no last frame. Remove it or choose another model' }
  if (input.sourceVideo && !offer.sourceVideo) return { ok: false, reason: 'This model takes no source video. Remove it or choose another model' }
  if (input.referenceVideo && !offer.referenceVideo) return { ok: false, reason: 'This model takes no reference video. Remove it or choose another model' }
  if (input.soundTrack && !offer.sound) return { ok: false, reason: 'This model takes no sound file. Remove it or choose another model' }
  if (references.length > 0 && !offer.references) return { ok: false, reason: 'This model takes no reference picture. Remove it or choose another model' }
  if (offer.references && references.length > offer.references.max) {
    return { ok: false, reason: offer.references.max === 1 ? 'This model takes one reference picture' : `This model takes up to ${offer.references.max} reference pictures` }
  }

  const seconds = paidSeconds(offer, input)
  const fromVideo = Boolean(offer.sourceVideo && input.sourceVideo)
  const fromMedia = fromVideo || (offer.lengthFrom === 'sound' && Boolean(offer.sound && input.soundTrack))
  // A length the seller lists is a rule; the studio's own guess for a seller that lists none binds only what is chosen.
  if (fromMedia ? offer.durationsListed && !offer.durations.includes(seconds) : !offer.durations.includes(seconds)) {
    const [first, last] = [offer.durations[0], offer.durations[offer.durations.length - 1]]
    return { ok: false, reason: fromMedia ? `This model takes ${first} to ${last} seconds, and the ${fromVideo ? 'video' : 'sound'} is ${seconds}` : `This model makes ${first} to ${last} seconds` }
  }
  if (offer.resolutions.length > 0 && !offer.resolutions.includes(input.resolution)) {
    return { ok: false, reason: `Choose one of the seller's resolutions: ${offer.resolutions.join(', ')}` }
  }
  if (input.aspectRatio && !offer.aspectRatios.includes(input.aspectRatio)) return { ok: false, reason: 'Choose one of the listed shapes' }
  const characters = [input.firstFrame, input.lastFrame, input.sourceVideo?.dataUrl, input.referenceVideo, input.soundTrack?.dataUrl, ...references].reduce<number>((sum, each) => sum + (each?.length ?? 0), 0)
  if (characters > MAX_MEDIA_CHARACTERS) return { ok: false, reason: 'These files are too large together for one request (about 24 MB in all). Use smaller ones' }
  const priced = priceRequest(
    offer,
    videoGenRequest(offer, {
      ...input,
      firstFrame: input.firstFrame ? STUB_FRAME : null,
      lastFrame: input.lastFrame ? STUB_FRAME : null,
      sourceVideo: input.sourceVideo ? { ...input.sourceVideo, dataUrl: STUB_VIDEO } : null,
      referenceVideo: input.referenceVideo ? STUB_VIDEO : null,
      references: references.map(() => STUB_FRAME),
      soundTrack: input.soundTrack ? { ...input.soundTrack, dataUrl: STUB_SOUND } : null,
    }),
  )
  if (!priced.ok) return priced
  if (priced.usdc > MAX_GENERATION_USDC) return { ok: false, reason: ABOVE_CAP }
  return priced
}

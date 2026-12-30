/**
 * Made-up sellers in the shape real ones announce, for the tests. The app
 * never shows them. The sellers, their ids, addresses and prices are invented (addresses
 * are from the documentation range 203.0.113.0/24); the model ids only follow
 * the patterns real ids have, so they fall into the same families.
 *
 * Between them they cover every case the offer reading has to handle: a free
 * model, a seller that lists its fields and one that lists none, a test price,
 * a failing service, an edit-only model, a seller a browser cannot reach, and
 * video models that say what they take beside ones that only hint at it:
 * from a prompt or frames, from references, and on a source video (edit,
 * extend, lip sync, upscale).
 */
import { sellerSummaryFromMetadata, type PeerMetadata, type SellerSummary } from '@antseed/web-sdk'

const BASE_CAPABILITIES = ['verification.response-auth.v1', 'payments.cooperative-close.v1', 'transport.signed-sdp.v1', 'transport.tcp-enc.v1']
const DEFAULT_PRICING = { inputUsdPerMillion: 0, outputUsdPerMillion: 0 }

export const SAMPLE_SELLER_ONE = '1'.repeat(40)
export const SAMPLE_SELLER_TWO = '2'.repeat(40)
export const SAMPLE_SELLER_THREE = '3'.repeat(40)

interface Service {
  id: string
  protocol: 'openai-images' | 'venice-video' | 'fal-video'
  capabilities: Record<string, unknown>
  components: { unit: string; priceUsd: number; match?: Record<string, string> }[]
  health?: 'healthy' | 'failing'
}

function provider(name: string, services: Service[]) {
  const each = <T,>(value: (service: Service) => T) => Object.fromEntries(services.map((service) => [service.id, value(service)]))
  return {
    provider: name,
    services: services.map((service) => service.id),
    defaultPricing: DEFAULT_PRICING,
    maxConcurrency: 8,
    currentLoad: 0,
    serviceCategories: each((service) => [service.protocol === 'openai-images' ? 'image' : 'video', 'creative']),
    serviceApiProtocols: each((service) => [service.protocol]),
    serviceCapabilities: each((service) => service.capabilities),
    serviceUnitBillingModels: each((service) => ({ [service.protocol]: { version: 1, components: service.components } })),
    serviceHealth: Object.fromEntries(
      services.filter((service) => service.health).map((service) => [service.id, { status: service.health, checkedAt: 1_798_149_000_000, source: 'traffic' }]),
    ),
  }
}

function seller(fields: { peerId: string; displayName: string; publicAddress: string; webrtc: boolean; providers: unknown[] }): PeerMetadata {
  return {
    peerId: fields.peerId,
    version: 20,
    displayName: fields.displayName,
    publicAddress: fields.publicAddress,
    region: 'unknown',
    timestamp: 1_798_149_000_000,
    capabilities: [...BASE_CAPABILITIES, ...(fields.webrtc ? ['transport.webrtc.v1'] : [])],
    providers: fields.providers,
    signature: '00'.repeat(65),
  } as unknown as PeerMetadata
}

const perSecond = (tiers: Record<string, number>) => Object.entries(tiers).map(([resolution, priceUsd]) => ({ unit: 'video_seconds', priceUsd, match: { resolution } }))
const perImage = (priceUsd: number) => [{ unit: 'output_images', priceUsd }]
const image = (fields?: string[]) => ({ inputs: ['text'], outputs: ['image'], ...(fields ? { supportedParameters: fields } : {}) })

/** Reachable. Pictures over the OpenAI images API and videos over Venice's, with what each video model takes spelled out. */
const sellerOne = seller({
  peerId: SAMPLE_SELLER_ONE,
  displayName: 'Sample Seller One',
  publicAddress: '203.0.113.31:6882',
  webrtc: true,
  providers: [
    provider('openai', [
      { id: 'z-image-turbo', protocol: 'openai-images', capabilities: image(['n', 'response_format', 'size']), components: perImage(0), health: 'healthy' },
      { id: 'flux-2-pro', protocol: 'openai-images', capabilities: image(['output_compression', 'output_format', 'response_format', 'size']), components: perImage(0.03), health: 'healthy' },
      // Lists no fields: only the model and the prompt are sent.
      { id: 'gpt-image-2', protocol: 'openai-images', capabilities: image(), components: perImage(0.04) },
      // Needs a picture to change.
      { id: 'gpt-image-2-edit', protocol: 'openai-images', capabilities: { inputs: ['text', 'image'], outputs: ['image'] }, components: perImage(0.1) },
      // A test price.
      { id: 'nano-banana-2', protocol: 'openai-images', capabilities: image(['size']), components: perImage(0.00002) },
      { id: 'qwen-image-3', protocol: 'openai-images', capabilities: image(['size']), components: perImage(0.02), health: 'failing' },
      // No family rule knows it: listed under its own id.
      { id: 'example-sketch-1', protocol: 'openai-images', capabilities: image(['size']), components: perImage(0.005) },
    ]),
    provider('venice-video', [
      {
        id: 'seedance-2-0-text-to-video',
        protocol: 'venice-video',
        capabilities: {
          inputs: ['text'],
          outputs: ['video'],
          video: { resolutions: ['480p', '720p'], durationsSeconds: [5, 10], aspectRatios: ['16:9', '9:16', '1:1'], audio: true },
        },
        components: perSecond({ '480p': 0.03, '720p': 0.06 }),
        health: 'healthy',
      },
      {
        id: 'seedance-2-0-image-to-video',
        protocol: 'venice-video',
        capabilities: {
          inputs: ['text', 'image'],
          outputs: ['video'],
          video: { inputs: ['first_frame', 'last_frame'], requiredInputs: ['first_frame'], resolutions: ['480p', '720p'], durationsSeconds: [5, 10], aspectRatios: ['adaptive'], audio: true },
        },
        components: perSecond({ '480p': 0.035, '720p': 0.07 }),
      },
      // Changes a source video: listed under "Edit", and paid by that video's length.
      {
        id: 'happywan-video-to-video',
        protocol: 'venice-video',
        capabilities: { inputs: ['text', 'video'], outputs: ['video'], video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['720p'] } },
        components: perSecond({ '720p': 0.065 }),
      },
      // Continues a source video, and lists the lengths it takes.
      {
        id: 'happywan-extend-video',
        protocol: 'venice-video',
        capabilities: { inputs: ['text', 'video'], outputs: ['video'], video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['720p'], durationsSeconds: [2, 3, 4, 5, 6, 7, 8] } },
        components: perSecond({ '720p': 0.045 }),
      },
      // Enlarges a video: paid by the video, takes no words, and its tiers are factors. The seller lists `prompt` all the same.
      {
        id: 'topaz-video-upscale',
        protocol: 'venice-video',
        capabilities: { inputs: ['video'], outputs: ['video'], supportedParameters: ['duration', 'prompt', 'resolution', 'video_url'], video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['2x', '4x'], audio: false } },
        components: [{ unit: 'video_generations', priceUsd: 0.044 }],
      },
      // A new clip guided by pictures, and by a video where the seller prices one.
      {
        id: 'pixverse-v7-reference-to-video',
        protocol: 'venice-video',
        capabilities: {
          inputs: ['text', 'image', 'video'],
          outputs: ['video'],
          video: { inputs: ['reference_image', 'reference_video'], requiredInputs: ['reference_image'], resolutions: ['720p'], durationsSeconds: [5, 8], aspectRatios: ['16:9', '9:16'], audio: true },
        },
        components: [
          { unit: 'video_seconds', priceUsd: 0.08, match: { resolution: '720p', reference_video: 'false' } },
          { unit: 'video_seconds', priceUsd: 0.12, match: { resolution: '720p', reference_video: 'true' } },
        ],
      },
      // Takes a reference video and lists no price for one: the buyer would refuse it, so no place is shown for it.
      {
        id: 'example-guide-reference-to-video',
        protocol: 'venice-video',
        capabilities: { inputs: ['text', 'image', 'video'], outputs: ['video'], video: { inputs: ['reference_image', 'reference_video'], resolutions: ['720p'], durationsSeconds: [5] } },
        components: perSecond({ '720p': 0.07 }),
      },
      // A talking picture: as long as its sound, which it cannot run without.
      {
        id: 'example-avatar-1',
        protocol: 'venice-video',
        capabilities: { inputs: ['image', 'audio'], outputs: ['video'], video: { inputs: ['first_frame', 'audio'], requiredInputs: ['first_frame', 'audio'], resolutions: ['720p'] } },
        components: perSecond({ '720p': 0.09 }),
      },
      // Dearer than one click may spend at any length.
      {
        id: 'veo-3-1-text-to-video',
        protocol: 'venice-video',
        capabilities: { inputs: ['text'], outputs: ['video'], video: { resolutions: ['1080p'], durationsSeconds: [8], audio: true } },
        components: perSecond({ '1080p': 0.4 }),
      },
    ]),
  ],
})

/** Reachable. Videos over fal's API from a seller that lists request fields and nothing else about the models. */
const sellerTwo = seller({
  peerId: SAMPLE_SELLER_TWO,
  displayName: 'Sample Seller Two',
  publicAddress: '203.0.113.32:6882',
  webrtc: true,
  providers: [
    provider('fal-video', [
      {
        id: 'example/kling-video/v3/standard/text-to-video',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['aspect_ratio', 'duration', 'generate_audio', 'negative_prompt', 'prompt'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.05 }],
      },
      {
        id: 'example/kling-video/v3/standard/image-to-video',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['duration', 'end_image_url', 'generate_audio', 'prompt', 'start_image_url'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.055 }],
      },
      // Counts frames instead of seconds: cannot be priced by length.
      {
        id: 'example/wan-3/frames',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['num_frames', 'prompt', 'resolution'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.04 }],
      },
      // A test price.
      {
        id: 'example/grok-imagine/text-to-video',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['duration', 'prompt'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.000022 }],
      },
      // Takes a source video.
      {
        id: 'example/seedance-2/video-edit',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['duration', 'prompt', 'video_url'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.1 }],
      },
      // Lip sync on a video, from a seller that only lists fields: no prompt and no length among them.
      {
        id: 'example/sync/lipsync-2',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['audio_url', 'video_url'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.05 }],
      },
      // A reference model on fal that names its picture field, and one that names none and so cannot be sent any.
      {
        id: 'example/kling-video/v3/standard/reference-to-video',
        protocol: 'fal-video',
        capabilities: { supportedParameters: ['aspect_ratio', 'duration', 'image_urls', 'prompt'] },
        components: [{ unit: 'video_seconds', priceUsd: 0.06 }],
      },
      {
        id: 'example/mystery/reference-to-video',
        protocol: 'fal-video',
        capabilities: {},
        components: [{ unit: 'video_seconds', priceUsd: 0.06 }],
      },
    ]),
    provider('openai', [{ id: 'flux-2-pro', protocol: 'openai-images', capabilities: image(['size']), components: perImage(0.05) }]),
  ],
})

/** No WebRTC: a browser cannot reach it, however cheap it is. */
const sellerThree = seller({
  peerId: SAMPLE_SELLER_THREE,
  displayName: 'Sample Seller Three',
  publicAddress: '203.0.113.33:6882',
  webrtc: false,
  providers: [provider('openai', [{ id: 'gpt-image-2', protocol: 'openai-images', capabilities: image(['size']), components: perImage(0.001) }])],
})

export const SAMPLE_SNAPSHOT: PeerMetadata[] = [sellerOne, sellerTwo, sellerThree]

export const SAMPLE_SELLERS: SellerSummary[] = SAMPLE_SNAPSHOT.map(sellerSummaryFromMetadata)

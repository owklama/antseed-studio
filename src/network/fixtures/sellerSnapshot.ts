/**
 * A trimmed relay snapshot in the shape real sellers announce (metadata v20),
 * with made-up sellers, addresses, model names and prices. Addresses are from
 * the documentation range 203.0.113.0/24.
 */
import type { PeerMetadata } from '@antseed/web-sdk'

const BASE_CAPABILITIES = ['verification.response-auth.v1', 'payments.cooperative-close.v1', 'transport.signed-sdp.v1', 'transport.tcp-enc.v1']

function seller(fields: { peerId: string; displayName?: string; publicAddress?: string; webrtc: boolean; providers: unknown[] }): PeerMetadata {
  return {
    peerId: fields.peerId,
    version: 20,
    ...(fields.displayName ? { displayName: fields.displayName } : {}),
    ...(fields.publicAddress ? { publicAddress: fields.publicAddress } : {}),
    region: 'unknown',
    timestamp: 1_798_149_000_000,
    capabilities: [...BASE_CAPABILITIES, ...(fields.webrtc ? ['transport.webrtc.v1'] : [])],
    providers: fields.providers,
    signature: '00'.repeat(65),
  } as unknown as PeerMetadata
}

function perSecond(tiers: Record<string, number>) {
  return {
    version: 1,
    components: Object.entries(tiers).flatMap(([resolution, priceUsd]) => [
      { unit: 'video_generations', priceUsd: 0, match: { resolution } },
      { unit: 'video_seconds', priceUsd, match: { resolution } },
    ]),
  }
}

const DEFAULT_PRICING = { inputUsdPerMillion: 0, outputUsdPerMillion: 0 }

export const SELLER_A = 'a'.repeat(40)
export const SELLER_B = 'b'.repeat(40)
export const SELLER_C = 'c'.repeat(40)

/** Reachable from a browser. Sells a prompt edit, an extend model and an upscaler over Venice's video API. */
const sellerA = seller({
  peerId: SELLER_A,
  displayName: 'Example Seller A',
  publicAddress: '203.0.113.10:6882',
  webrtc: true,
  providers: [
    {
      provider: 'venice-video',
      services: ['example-video-to-video', 'example-extend-video', 'example-video-upscale'],
      defaultPricing: DEFAULT_PRICING,
      maxConcurrency: 8,
      currentLoad: 0,
      serviceCategories: {
        'example-video-to-video': ['video', 'creative'],
        'example-extend-video': ['video', 'creative'],
        'example-video-upscale': ['video', 'creative'],
      },
      serviceApiProtocols: {
        'example-video-to-video': ['venice-video'],
        'example-extend-video': ['venice-video'],
        'example-video-upscale': ['venice-video'],
      },
      serviceCapabilities: {
        'example-video-to-video': {
          inputs: ['text', 'video'],
          outputs: ['video'],
          video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['1080p', '720p', '480p'], aspectRatios: ['adaptive'], audio: true },
        },
        'example-extend-video': {
          inputs: ['text', 'video'],
          outputs: ['video'],
          video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['1080p', '720p', '480p'], aspectRatios: ['adaptive'], audio: true, durationsSeconds: [2, 3, 4, 5, 6, 7, 8] },
        },
        'example-video-upscale': {
          inputs: ['video'],
          outputs: ['video'],
          video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['2x', '4x'], audio: false },
        },
      },
      serviceUnitBillingModels: {
        'example-video-to-video': { 'venice-video': perSecond({ '1080p': 0.13, '720p': 0.065, '480p': 0.0325 }) },
        'example-extend-video': { 'venice-video': perSecond({ '1080p': 0.09, '720p': 0.045, '480p': 0.0225 }) },
        'example-video-upscale': { 'venice-video': { version: 1, components: [{ unit: 'video_generations', priceUsd: 0.044 }] } },
      },
      serviceHealth: {
        'example-video-to-video': { status: 'healthy', checkedAt: 1_798_149_000_000, source: 'traffic' },
      },
    },
  ],
})

/** No WebRTC: a browser cannot reach it. Sells edits over fal's video API, one of which needs a character image. */
const sellerB = seller({
  peerId: SELLER_B,
  displayName: 'Example Seller B',
  publicAddress: '203.0.113.20:6882',
  webrtc: false,
  providers: [
    {
      provider: 'fal-video',
      services: ['example/v1/edit-video', 'example/recast'],
      defaultPricing: DEFAULT_PRICING,
      maxConcurrency: 4,
      currentLoad: 0,
      serviceCategories: { 'example/v1/edit-video': ['video'], 'example/recast': ['video'] },
      serviceApiProtocols: { 'example/v1/edit-video': ['fal-video'], 'example/recast': ['fal-video'] },
      serviceCapabilities: {
        'example/v1/edit-video': {
          inputs: ['text', 'video'],
          outputs: ['video'],
          supportedParameters: ['duration', 'prompt', 'resolution', 'video_url'],
          video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['720p', '1080p'], durationsSeconds: [2, 3, 4, 5, 6, 7, 8, 9, 10] },
        },
        'example/recast': {
          inputs: ['text', 'video', 'image'],
          outputs: ['video'],
          video: { inputs: ['video', 'reference_image'], requiredInputs: ['video', 'reference_image'], resolutions: ['768P', '1080P'] },
        },
      },
      serviceUnitBillingModels: {
        'example/v1/edit-video': {
          'fal-video': {
            version: 1,
            components: [
              { unit: 'video_seconds', priceUsd: 0.01, match: { resolution: '720p' } },
              { unit: 'video_seconds', priceUsd: 0.02, match: { resolution: '1080p' } },
            ],
          },
        },
        'example/recast': {
          'fal-video': {
            version: 1,
            components: [
              { unit: 'video_seconds', priceUsd: 0.3, match: { resolution: '768P' } },
              { unit: 'video_seconds', priceUsd: 0.45, match: { resolution: '1080P' } },
            ],
          },
        },
      },
      serviceHealth: {},
    },
  ],
})

/** Reachable and the cheapest, but its own health check says the service is failing. Also sells chat, which is not an edit. */
const sellerC = seller({
  peerId: SELLER_C,
  publicAddress: '203.0.113.30:6882',
  webrtc: true,
  providers: [
    {
      provider: 'openai',
      services: ['example-chat'],
      defaultPricing: { inputUsdPerMillion: 0.1, outputUsdPerMillion: 0.4 },
      maxConcurrency: 16,
      currentLoad: 0,
      serviceCategories: { 'example-chat': ['chat'] },
      serviceApiProtocols: { 'example-chat': ['openai-chat-completions'] },
      serviceCapabilities: { 'example-chat': { inputs: ['text'], outputs: ['text'] } },
      serviceHealth: { 'example-chat': { status: 'healthy', checkedAt: 1_798_149_000_000, source: 'probe' } },
    },
    {
      provider: 'venice-video',
      services: ['example-video-to-video', 'example-unpriced-edit'],
      defaultPricing: DEFAULT_PRICING,
      maxConcurrency: 8,
      currentLoad: 0,
      serviceCategories: { 'example-video-to-video': ['video'], 'example-unpriced-edit': ['video'] },
      serviceApiProtocols: { 'example-video-to-video': ['venice-video'], 'example-unpriced-edit': ['venice-video'] },
      serviceCapabilities: {
        // Some sellers list the fields a model takes instead of its inputs.
        'example-video-to-video': {
          outputs: ['video'],
          supportedParameters: ['audio', 'duration', 'prompt', 'resolution', 'video_url'],
          video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['720p', '480p'], aspectRatios: ['adaptive'], audio: true },
        },
        'example-unpriced-edit': {
          inputs: ['text', 'video'],
          outputs: ['video'],
          video: { inputs: ['video'], requiredInputs: ['video'], resolutions: ['480p'] },
        },
      },
      serviceUnitBillingModels: {
        'example-video-to-video': { 'venice-video': perSecond({ '720p': 0.02, '480p': 0.01 }) },
      },
      serviceHealth: {
        'example-video-to-video': { status: 'failing', checkedAt: 1_798_149_000_000, source: 'probe' },
      },
    },
  ],
})

export const SELLER_SNAPSHOT: PeerMetadata[] = [sellerA, sellerB, sellerC]

import type { EditKind } from './types'

/**
 * Demo catalog. The models and prices are copied from the live Antseed video
 * catalog as it stood on 2026-12-24, so quotes look like the real thing. The
 * seller names are made up. Nothing here talks to the network yet: when it does, this file
 * is replaced by `GET /v1/models?type=videos`.
 */

export interface PriceTier {
  resolution: string
  /** USD per second of video. 0 when the model charges per clip only. */
  perSecondUsd: number
  /** USD charged once per clip, on top of the per-second price. */
  perClipUsd: number
}

export interface ModelOffer {
  id: string
  name: string
  sellerName: string
  /** Seller reputation, 0 to 100, as the network reports it. */
  reputation: number
  /** Shortest and longest clip the model takes, in seconds. Null when the seller does not say. */
  minSeconds: number | null
  maxSeconds: number | null
  tiers: PriceTier[]
  /** True when the model accepts a reference image. */
  takesReference: boolean
}

export interface ToolPreset {
  id: string
  label: string
  /** Text sent to the model for this preset. */
  prompt: string
}

export interface SettingOption {
  id: string
  label: string
  /** One line on when to pick it. */
  description?: string
}

/**
 * A choice a tool offers beyond the model and the resolution. These are
 * placeholders for the demo: the real ones will come from each model's own
 * schema on the network, and do not change the price here.
 */
export interface ToolSetting {
  id: string
  label: string
  /** The first option is the default. */
  options: SettingOption[]
}

export interface Tool {
  kind: EditKind
  label: string
  /** One plain sentence on what the tool does to the selected range. */
  description: string
  /** Placeholder for the prompt box. */
  promptHint: string
  /** 'required' tools cannot run without a prompt or a preset. */
  prompt: 'required' | 'optional' | 'none'
  reference: 'required' | 'optional' | 'none'
  /** What the reference image is, in the tool's words. */
  referenceLabel: string | null
  presets: ToolPreset[]
  /** Offer ids, best default first. */
  modelIds: string[]
  /** Extra choices, shown as cells. Most tools have none. */
  settings?: ToolSetting[]
  /** A short caution shown under the model, when the tool has one. */
  note?: string
}

const OFFERS: ModelOffer[] = [
  {
    id: 'fal-ai/wan/v2.7/edit-video',
    name: 'Wan 2.7 Edit',
    sellerName: 'Demo Seller One',
    reputation: 76,
    minSeconds: 2,
    maxSeconds: 10,
    tiers: [
      { resolution: '720p', perSecondUsd: 0.1, perClipUsd: 0 },
      { resolution: '1080p', perSecondUsd: 0.15, perClipUsd: 0 },
    ],
    takesReference: true,
  },
  {
    id: 'kling/v4/video-to-video/edit',
    name: 'Kling 4 Edit',
    sellerName: 'Demo Seller One',
    reputation: 76,
    minSeconds: 3,
    maxSeconds: 30,
    tiers: [
      { resolution: '720p', perSecondUsd: 0.21, perClipUsd: 0 },
      { resolution: '1080p', perSecondUsd: 0.314, perClipUsd: 0 },
    ],
    takesReference: true,
  },
  {
    id: 'minimax/h3-max/recast',
    name: 'MiniMax H3 Max Recast',
    sellerName: 'Demo Seller One',
    reputation: 76,
    minSeconds: null,
    maxSeconds: null,
    tiers: [
      { resolution: '768p', perSecondUsd: 0.3, perClipUsd: 0 },
      { resolution: '1080p', perSecondUsd: 0.45, perClipUsd: 0 },
    ],
    takesReference: true,
  },
  {
    id: 'happywan-video-to-video',
    name: 'HappyWan Video to Video',
    sellerName: 'Demo Seller Two',
    reputation: 74,
    minSeconds: null,
    maxSeconds: null,
    tiers: [
      { resolution: '480p', perSecondUsd: 0.03185, perClipUsd: 0 },
      { resolution: '720p', perSecondUsd: 0.0637, perClipUsd: 0 },
      { resolution: '1080p', perSecondUsd: 0.1274, perClipUsd: 0 },
    ],
    takesReference: false,
  },
  {
    id: 'topaz-video-upscale',
    name: 'Topaz Video Upscale',
    sellerName: 'Demo Seller Two',
    reputation: 74,
    minSeconds: null,
    maxSeconds: null,
    tiers: [
      { resolution: '2x', perSecondUsd: 0, perClipUsd: 0.0441 },
      { resolution: '4x', perSecondUsd: 0, perClipUsd: 0.0441 },
    ],
    takesReference: false,
  },
  {
    id: 'happywan-extend-video',
    name: 'HappyWan Extend',
    sellerName: 'Demo Seller Two',
    reputation: 74,
    minSeconds: 2,
    maxSeconds: 45,
    tiers: [
      { resolution: '480p', perSecondUsd: 0.02254, perClipUsd: 0 },
      { resolution: '720p', perSecondUsd: 0.04508, perClipUsd: 0 },
      { resolution: '1080p', perSecondUsd: 0.08918, perClipUsd: 0 },
    ],
    takesReference: false,
  },
]

const GENERAL_EDITORS = [
  'fal-ai/wan/v2.7/edit-video',
  'kling/v4/video-to-video/edit',
  'happywan-video-to-video',
]

const REFERENCE_EDITORS = [
  'kling/v4/video-to-video/edit',
  'fal-ai/wan/v2.7/edit-video',
  'minimax/h3-max/recast',
]

export const TOOLS: Tool[] = [
  {
    kind: 'prompt',
    label: 'Edit with prompt',
    description: 'Describe a change and the model redraws the selected seconds.',
    promptHint: 'Make it snow, and add steam rising from the cup',
    prompt: 'required',
    reference: 'optional',
    referenceLabel: 'Reference image',
    presets: [],
    modelIds: GENERAL_EDITORS,
  },
  {
    kind: 'swap-person',
    label: 'Swap person',
    description: 'Replace the person on screen with the one in your photo.',
    promptHint: 'Keep the blue jacket and the same pose',
    prompt: 'optional',
    reference: 'required',
    referenceLabel: 'Photo of the new person',
    presets: [],
    modelIds: REFERENCE_EDITORS,
  },
  {
    kind: 'location',
    label: 'Change location',
    description: 'Move the scene somewhere else and keep the people as they are.',
    promptHint: 'A night market in the rain, neon signs behind her',
    prompt: 'required',
    reference: 'optional',
    referenceLabel: 'Photo of the place',
    presets: [],
    modelIds: REFERENCE_EDITORS,
  },
  {
    kind: 'relight',
    label: 'Relight',
    description: 'Change the light on the scene without changing what is in it.',
    promptHint: 'Warm window light from the left',
    prompt: 'optional',
    reference: 'optional',
    referenceLabel: 'Light reference',
    presets: [
      { id: 'golden-hour', label: 'Golden hour', prompt: 'Relight the scene with low, warm golden-hour sun.' },
      { id: 'overcast', label: 'Overcast', prompt: 'Relight the scene with soft, even overcast daylight.' },
      { id: 'night', label: 'Night', prompt: 'Relight the scene as night, lit by cool moonlight and practical lamps.' },
      { id: 'neon', label: 'Neon', prompt: 'Relight the scene with coloured neon light from off screen.' },
      { id: 'studio', label: 'Studio', prompt: 'Relight the scene with a clean studio key light and soft fill.' },
      { id: 'hard-neutral-split', label: 'Hard neutral split', prompt: 'Relight the scene with one hard, neutral white light from the side, so half of the subject is lit and the other half falls into deep shadow.' },
      { id: 'golden-hard-rembrandt', label: 'Golden hard Rembrandt', prompt: 'Relight the scene with a hard, golden key light from high on one side, leaving a small triangle of light on the shadowed cheek and deep, warm shadows.' },
      { id: 'white-overhead-spot', label: 'White overhead spot', prompt: 'Relight the scene with a single white spotlight from directly overhead, a tight pool of light on the subject and darkness around it.' },
      { id: 'white-grazing-side', label: 'White grazing side contrast', prompt: 'Relight the scene with a hard white light grazing across from one side at a low angle, with bright highlights, long shadows and strong contrast.' },
      { id: 'amber-key-cobalt-edge', label: 'Amber key cobalt edge', prompt: 'Relight the scene with a warm amber key light on the subject and a cobalt blue edge light from behind, over a deep blue background.' },
      { id: 'red-cyan-hard-cross', label: 'Red cyan hard cross', prompt: 'Relight the scene with two hard coloured lights crossing from opposite sides, saturated red from one and cyan from the other.' },
    ],
    modelIds: GENERAL_EDITORS,
  },
  {
    kind: 'camera',
    label: 'Move camera',
    description: 'Add a camera move to the selected seconds.',
    promptHint: 'Slow and steady, end on her hands',
    prompt: 'optional',
    reference: 'none',
    referenceLabel: null,
    presets: [
      { id: 'dolly-in', label: 'Dolly in', prompt: 'The camera dollies in steadily toward the subject, with natural parallax between foreground and background.' },
      { id: 'dolly-out', label: 'Dolly out', prompt: 'The camera dollies back steadily away from the subject, revealing more of the scene.' },
      { id: 'push-in', label: 'Slow push in', prompt: 'The camera pushes in slowly toward the subject.' },
      { id: 'crash-zoom-in', label: 'Crash zoom in', prompt: 'The camera crash zooms in on the subject, very fast, and lands on a tight close-up.' },
      { id: 'slow-zoom', label: 'Slow zoom', prompt: 'The lens zooms in very slowly on the subject while the camera stays where it is.' },
      { id: 'dolly-zoom', label: 'Dolly zoom', prompt: 'A dolly zoom: the camera moves back while the lens zooms in, so the subject stays the same size and the background stretches behind them.' },
      { id: 'pull-out', label: 'Pull out', prompt: 'The camera pulls back slowly to reveal the scene.' },
      { id: 'pan-left', label: 'Pan left', prompt: 'The camera pans left across the scene.' },
      { id: 'pan-right', label: 'Pan right', prompt: 'The camera pans right across the scene.' },
      { id: 'crane-up', label: 'Crane up', prompt: 'The camera rises on a crane, looking down at the subject.' },
      { id: 'crane-down', label: 'Crane down', prompt: 'The camera comes down on a crane from high above to the level of the subject.' },
      { id: 'orbit', label: 'Orbit', prompt: 'The camera orbits around the subject.' },
      { id: 'orbit-left', label: 'Orbit left', prompt: 'The camera orbits to the left around the subject, keeping them in the centre of the frame.' },
      { id: 'orbit-right', label: 'Orbit right', prompt: 'The camera orbits to the right around the subject, keeping them in the centre of the frame.' },
      { id: 'orbit-360', label: 'Orbit 360', prompt: 'The camera makes one full circle around the subject, keeping them in the centre of the frame.' },
      { id: 'orbit-walk', label: 'Orbit walk', prompt: 'The camera circles the subject at walking pace, at eye level, as if carried around them.' },
      { id: 'overhead', label: 'Overhead', prompt: 'The camera rises and tilts until it looks straight down on the subject from overhead.' },
      { id: 'dutch-push', label: 'Dutch push', prompt: 'The camera pushes in toward the subject while it rolls into a tilted, dutch angle.' },
      { id: 'barrel-roll', label: 'Barrel roll', prompt: 'The camera rolls a full turn around its own lens axis while it moves toward the subject.' },
      { id: 'snorricam', label: 'Snorricam', prompt: 'A snorricam shot: the camera is fixed to the subject and faces them, so they stay still in the frame while the world moves around them.' },
      { id: 'handheld', label: 'Handheld', prompt: 'The shot is handheld: the camera follows the subject with small, natural shakes and drifts.' },
      { id: 'fpv', label: 'FPV drone', prompt: 'The camera flies through the scene like a first-person drone, fast and low, banking as it turns toward the subject.' },
      { id: 'robo-arm', label: 'Robo arm', prompt: 'The camera moves like a motion-control robot arm, a fast and exact sweep that ends locked on the subject.' },
    ],
    modelIds: ['kling/v4/video-to-video/edit', 'fal-ai/wan/v2.7/edit-video'],
    note: 'Works best on steady shots',
  },
  {
    kind: 'angle',
    label: 'Change angle',
    description: 'Show the same moment from a different camera position.',
    promptHint: 'Keep her face in frame',
    prompt: 'optional',
    reference: 'none',
    referenceLabel: null,
    presets: [
      { id: 'front', label: 'Front', prompt: 'Show the scene from straight in front of the subject, at eye level.' },
      { id: 'three-quarter-left', label: '¾ left', prompt: 'Show the scene from a three-quarter view, with the camera at eye level to the left of the subject.' },
      { id: 'three-quarter-right', label: '¾ right', prompt: 'Show the scene from a three-quarter view, with the camera at eye level to the right of the subject.' },
      { id: 'profile-left', label: 'Profile left', prompt: 'Show the subject in profile, with the camera directly to their left at eye level.' },
      { id: 'profile-right', label: 'Profile right', prompt: 'Show the subject in profile, with the camera directly to their right at eye level.' },
      { id: 'back', label: 'Back', prompt: 'Show the scene from directly behind the subject, at eye level.' },
      { id: 'over-shoulder', label: 'Over right shoulder', prompt: 'Show the scene from over the right shoulder of the subject.' },
      { id: 'over-shoulder-left', label: 'Over left shoulder', prompt: 'Show the scene from over the left shoulder of the subject.' },
      { id: 'low', label: 'Low angle', prompt: 'Show the scene from a low camera angle, looking up.' },
      { id: 'high', label: 'High angle', prompt: 'Show the scene from a high camera angle, looking down.' },
      { id: 'top-down', label: 'Top-down', prompt: 'Show the scene from directly above, with the camera looking straight down.' },
      { id: 'high-three-quarter-left', label: 'High ¾ left', prompt: 'Show the scene from a high three-quarter view, with the camera above and to the left of the subject, looking down.' },
      { id: 'high-three-quarter-right', label: 'High ¾ right', prompt: 'Show the scene from a high three-quarter view, with the camera above and to the right of the subject, looking down.' },
      { id: 'low-three-quarter-left', label: 'Low ¾ left', prompt: 'Show the scene from a low three-quarter view, with the camera below and to the left of the subject, looking up.' },
      { id: 'low-three-quarter-right', label: 'Low ¾ right', prompt: 'Show the scene from a low three-quarter view, with the camera below and to the right of the subject, looking up.' },
      { id: 'rear-three-quarter-right', label: 'Rear ¾ right', prompt: 'Show the scene from a rear three-quarter view, with the camera behind and to the right of the subject.' },
      { id: 'wide', label: 'Wide', prompt: 'Show the scene as a wide shot.' },
      { id: 'close-up', label: 'Close-up', prompt: 'Show the scene as a close-up on the subject.' },
    ],
    modelIds: ['kling/v4/video-to-video/edit', 'fal-ai/wan/v2.7/edit-video'],
    note: 'Works best on steady shots',
  },
  {
    kind: 'upscale',
    label: 'Upscale',
    description: 'Sharpen the selected seconds and raise their resolution.',
    promptHint: '',
    prompt: 'none',
    reference: 'none',
    referenceLabel: null,
    presets: [],
    modelIds: ['topaz-video-upscale'],
    settings: [
      {
        id: 'frame-rate',
        label: 'Frame rate',
        options: [
          { id: 'source', label: 'Same as source' },
          { id: '30', label: '30 FPS' },
          { id: '60', label: '60 FPS' },
        ],
      },
      {
        id: 'footage',
        label: 'Footage',
        options: [
          { id: 'everyday', label: 'Everyday', description: 'Balanced sharpening for most video' },
          { id: 'ai', label: 'AI video', description: 'Cleans up generated footage' },
          { id: 'faces', label: 'Faces', description: 'Recovers detail in faces and skin' },
          { id: 'old-film', label: 'Old film', description: 'Restores grainy or damaged footage' },
        ],
      },
    ],
  },
  {
    kind: 'extend',
    label: 'Extend',
    description: 'Continue the selected seconds with new footage that follows on.',
    promptHint: 'She looks up and smiles',
    prompt: 'optional',
    reference: 'none',
    referenceLabel: null,
    presets: [],
    modelIds: ['happywan-extend-video'],
  },
]

export function getTool(kind: EditKind): Tool {
  const tool = TOOLS.find((t) => t.kind === kind)
  if (!tool) throw new Error(`Unknown tool: ${kind}`)
  return tool
}

export function getOffer(modelId: string): ModelOffer {
  const offer = OFFERS.find((o) => o.id === modelId)
  if (!offer) throw new Error(`Unknown model: ${modelId}`)
  return offer
}

/** The offers a tool can use, best default first. */
export function offersFor(kind: EditKind): ModelOffer[] {
  return getTool(kind).modelIds.map(getOffer)
}

export interface Quote {
  seconds: number
  resolution: string
  perSecondUsd: number
  perClipUsd: number
  totalUsd: number
}

export type QuoteResult =
  | { ok: true; quote: Quote }
  | { ok: false; reason: 'too-short' | 'too-long' | 'no-price'; limitSeconds: number | null }

/**
 * Price an edit the way the network bills it: per second of whole seconds,
 * plus any per-clip charge, at the chosen resolution. Refuses a length the
 * model does not take, as the seller would.
 */
export function quoteSampleEdit(offer: ModelOffer, seconds: number, resolution: string): QuoteResult {
  const whole = Math.max(1, Math.round(seconds))
  if (offer.minSeconds !== null && whole < offer.minSeconds) {
    return { ok: false, reason: 'too-short', limitSeconds: offer.minSeconds }
  }
  if (offer.maxSeconds !== null && whole > offer.maxSeconds) {
    return { ok: false, reason: 'too-long', limitSeconds: offer.maxSeconds }
  }
  const tier = offer.tiers.find((t) => t.resolution === resolution)
  if (!tier) return { ok: false, reason: 'no-price', limitSeconds: null }
  const totalUsd = roundUsd(tier.perSecondUsd * whole + tier.perClipUsd)
  return {
    ok: true,
    quote: {
      seconds: whole,
      resolution,
      perSecondUsd: tier.perSecondUsd,
      perClipUsd: tier.perClipUsd,
      totalUsd,
    },
  }
}

/** USDC has six decimals; keep quotes to that precision. */
export function roundUsd(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

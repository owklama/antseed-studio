/** The kinds of AI edit the room offers. */
export type EditKind =
  | 'prompt'
  | 'swap-person'
  | 'location'
  | 'relight'
  | 'camera'
  | 'angle'
  | 'upscale'
  | 'extend'

/** The video being edited. Lives in the browser as an object URL. */
export interface Clip {
  id: string
  name: string
  url: string
  /** Seconds. */
  duration: number
  width: number
  height: number
  /** Evenly spaced frames as data URLs, for the film strip. May be empty while loading. */
  thumbnails: string[]
  /**
   * This video's id in the asset library (src/library), once it is stored
   * there. Absent for the built-in sample (it is never stored), while the file
   * is still being stored, and when this browser could not store it.
   */
  sourceAssetId?: string | null
}

/** A picture given to a model to work from: a face, a place, a product, a light. */
export interface ReferenceImage {
  name: string
  /** Data URL, for showing it back. */
  url: string
}

/**
 * One stroke painted over the picture to mark what an edit may change.
 * Everything is a fraction of the picture, so it holds at any size.
 */
export interface MaskStroke {
  /** True for a stroke of the eraser, which removes paint under it. */
  erase: boolean
  /** Brush width as a fraction of the picture's width. */
  size: number
  /** x, y pairs, each 0 to 1 from the picture's top-left corner. */
  points: number[]
}

/** A tool setting as it was chosen, ready to show: "Frame rate", "60 FPS". */
export interface ChosenSetting {
  label: string
  value: string
}

/** A span of the clip, in seconds. `end` is exclusive and greater than `start`. */
export interface TimeRange {
  start: number
  end: number
}

export type LayerStatus = 'rendering' | 'ready' | 'failed'

/**
 * Where a real network edit stands.
 * - `preparing`: the range of the original is being cut and re-encoded in this browser. Nothing has been sent.
 * - `uploading`: the request (with the source inside it) is on its way and the payment is being agreed.
 * - `queued`: the seller accepted the job and has not started it.
 * - `processing`: the seller is making the video.
 * - `downloading`: the finished video is streaming back.
 * - `delivered`: the video is here, stored in this browser, and charged once.
 * - `failed`: over without a video. `LiveEdit.failure` says why and whether anything was charged.
 * - `kept`: nobody is waiting right now, but the job is remembered and can be resumed.
 * - `price-check`: the seller accepted at a price above the quote; nothing is downloaded (or charged) until the user agrees.
 * - `no-answer`: the request left and no answer came back, so a job may or may not exist.
 */
export type LivePhase =
  | 'preparing'
  | 'uploading'
  | 'queued'
  | 'processing'
  | 'downloading'
  | 'delivered'
  | 'failed'
  | 'kept'
  | 'price-check'
  | 'no-answer'

/** Why a real edit has no video. */
export interface LiveFailure {
  /** One plain line, ready to show. */
  reason: string
  /** Whether the video was charged. `unknown` only when a request left and nothing came back. */
  charged: 'no' | 'yes' | 'unknown'
}

/** What only a real, paid network edit has. A layer without this is a sample: a placeholder look nobody rendered or paid for. */
export interface LiveEdit {
  /** The exact price in USDC base units (6 decimals), as a decimal string: "159250" is 0.15925 USDC. The quote until the seller accepts, then the accepted price. */
  priceUsdc: string
  phase: LivePhase
  /** The finished video's id in the asset library (src/library); null until delivered. */
  resultId: string | null
  /**
   * An object URL of the finished MP4, playable in a video element; null until
   * delivered, and null again when its file is gone (see `missing`). The asset
   * library owns it and takes it back when the file is deleted. Never save it.
   */
  resultUrl: string | null
  /** Size of the finished MP4 in bytes, or how much has arrived while downloading. */
  bytes: number
  /** Set when `phase` is `failed`, `kept` or `no-answer`. */
  failure: LiveFailure | null
  /** The source key of the video this edit was made from (see src/live/results.ts). */
  source: string
  /** True when the edit was delivered but its file has since been deleted from Assets: there is nothing to play. */
  missing?: boolean
  /** The finished video's real size in pixels, read from the delivered file. Absent until delivered, or when the file could not be read. */
  resultWidth?: number
  resultHeight?: number
}

/** One AI edit, laid over a range of the base video as a strip on the timeline. */
export interface EditLayer {
  id: string
  kind: EditKind
  /** The seconds shown. Trimming moves these inside `fullStart` and `fullEnd`. */
  start: number
  end: number
  /** The seconds this edit was rendered (and paid) for. Never change after the edit is placed. */
  fullStart: number
  fullEnd: number
  /** Row above the base track; 0 is the row nearest the base video. */
  track: number
  prompt: string
  /** Name of a chosen preset (camera move, angle, light), when the tool has presets. */
  preset: string | null
  /** The pictures given to the model. Empty when none were. */
  references: ReferenceImage[]
  /** The tool's own settings as chosen (frame rate, look). Empty when the tool has none. */
  settings: ChosenSetting[]
  /** The painted area the edit is kept to. Empty means the whole picture. */
  mask: MaskStroke[]
  modelId: string
  modelName: string
  sellerName: string
  resolution: string
  /** The price in dollars, for showing. For a real edit this is `live.priceUsdc` as a number; never do sums with it. */
  priceUsd: number
  /** For a real edit: `rendering` in every phase before `delivered`, then `ready`, or `failed`. */
  status: LayerStatus
  /**
   * 0 to 1 while rendering. A sample edit counts up on a timer. A real edit has
   * no true percentage: this steps with `live.phase` (see LIVE_PHASE_PROGRESS)
   * so a bar still moves; show the phase, not this number, as the truth.
   */
  progress: number
  /** Hidden layers stay on the timeline but are left out of the result. */
  enabled: boolean
  createdAt: number
  /** Present on a real, paid network edit; absent on a sample edit. Use `isLiveEdit` to tell them apart. */
  live?: LiveEdit
}

/** True for a real, paid network edit; false for a sample (placeholder) edit. */
export function isLiveEdit(layer: Pick<EditLayer, 'live'>): layer is Pick<EditLayer, 'live'> & { live: LiveEdit } {
  return layer.live !== undefined
}

/** What the composer hands to the store to start an edit. */
export interface EditRequest {
  kind: EditKind
  range: TimeRange
  prompt: string
  preset: string | null
  references: ReferenceImage[]
  settings: ChosenSetting[]
  mask: MaskStroke[]
  modelId: string
  resolution: string
}

/**
 * How the viewer shows the result against the original.
 * - `final`: the result only.
 * - `compare`: one picture with a divider to drag between original and result.
 * - `split`: result above, original below.
 */
export type CompareMode = 'final' | 'compare' | 'split'

/** The brush that paints the mask: which end is down, and how wide it is. */
export interface Brush {
  mode: 'paint' | 'erase'
  /** Width as a fraction of the picture's width, MIN_BRUSH_SIZE to MAX_BRUSH_SIZE. */
  size: number
}

/** What the stage is showing: the editor, the walkthrough, or the page of keyboard shortcuts. */
export type StageView = 'edit' | 'how-it-works' | 'shortcuts'

/** A video that is being read in before it can be edited. */
export interface OpeningClip {
  name: string
  /** Seconds. Null until the file's metadata has been read. */
  duration: number | null
  /** A frame to show while the rest are read. Null until the first one is ready. */
  poster: string | null
  /** 0 to 1. */
  progress: number
}

/**
 * DEMO ONLY. The pretend wallet of demo mode: a made-up address and pretend
 * dollars. It is never a real wallet and never shown in live mode; the real
 * one is in `useLive` (src/live/store.ts). Read money through the selectors in
 * src/live/selectors.ts, which pick the right one for the mode.
 */
export interface DemoWallet {
  connected: boolean
  address: string | null
  balanceUsd: number
}

/** @deprecated The old name of `DemoWallet`. */
export type Wallet = DemoWallet

/** The undoable part of a project. */
export interface Snapshot {
  cuts: number[]
  layers: EditLayer[]
}

/** One step in the edit history. `before` is the project as it was before the step. */
export interface HistoryEntry {
  id: string
  label: string
  at: number
  before: Snapshot
}

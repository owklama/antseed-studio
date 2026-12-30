/**
 * The source of a real edit: the chosen seconds of the ORIGINAL video, made
 * into a file the strictest seller takes. This file is the pure part: what to
 * encode (the plan) and whether what came out may be sent (the check). The
 * encoder itself is in encode.ts and the reader in probe.ts.
 *
 * The rules, and why:
 * - MP4 with H.264 video: the one format every seller reads.
 * - No sound track: the strictest seller seen refuses a source with one.
 * - Constant frame rate and exactly N whole seconds (frames = N × rate): the
 *   seller measures the file and bills floor(length); a file a frame short of
 *   N seconds would be billed, or refused, as N − 1.
 * - At most 1280 on the long side: the models work at 480p to 1080p and a
 *   larger source only makes the upload bigger.
 * - Well under 24 MB (MAX_SOURCE_BYTES): the request limit.
 */
import { MAX_SOURCE_BYTES } from '../network/source.ts'
import type { EncodedFacts } from '../media/probe.ts'

/** Longest side of the encoded source, in pixels. */
export const MAX_SOURCE_SIDE = 1280

/** What the encoder aims to stay under: two thirds of the hard limit, since encoders overshoot. */
export const TARGET_SOURCE_BYTES = 16_000_000

/** Frame rates the source is encoded at. The original's rate is rounded into this band. */
export const MIN_FRAME_RATE = 12
export const MAX_FRAME_RATE = 30
const FALLBACK_FRAME_RATE = 24

/** Bits per pixel per frame for H.264 at a quality where the model sees clean input (about 4 Mbit/s at 1280×720, 30 fps). */
const BITS_PER_PIXEL_FRAME = 0.14
const MIN_BITRATE = 400_000

export interface SourceFacts {
  /** Display size of the original, after rotation. */
  width: number
  height: number
  /** The original's frame rate; null or 0 when it cannot be read. */
  frameRate: number | null
}

export interface SourcePlan {
  /** First second of the original that is sent, and how many. Both whole. */
  start: number
  seconds: number
  /** Even numbers, long side at most MAX_SOURCE_SIDE, never larger than the original. */
  width: number
  height: number
  /** Whole frames per second, constant. */
  frameRate: number
  /** Exactly `seconds × frameRate`. */
  frames: number
  /** Bits per second asked of the encoder. */
  bitrate: number
  /** `bitrate × seconds / 8`: about what the file should weigh. */
  expectedBytes: number
}

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2)

/** The encoded size: the original scaled down (never up) so its long side is at most MAX_SOURCE_SIDE, both sides even. */
export function sourceSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(width, height))
  const size = { width: even(width * scale), height: even(height * scale) }
  // Rounding to even can push a side just past the limit.
  if (size.width > MAX_SOURCE_SIDE) size.width = MAX_SOURCE_SIDE
  if (size.height > MAX_SOURCE_SIDE) size.height = MAX_SOURCE_SIDE
  return size
}

/** A whole, constant rate near the original's: 23.976 becomes 24, 29.97 becomes 30, 60 becomes 30. */
export function sourceFrameRate(frameRate: number | null): number {
  if (frameRate === null || !Number.isFinite(frameRate) || frameRate <= 0) return FALLBACK_FRAME_RATE
  let rate = Math.round(frameRate)
  // Halve high rates on whole steps, so 60 becomes 30 and 50 becomes 25 without judder.
  while (rate > MAX_FRAME_RATE) rate = Math.round(rate / 2)
  return Math.max(MIN_FRAME_RATE, rate)
}

export function planSource(facts: SourceFacts, range: { start: number; end: number }): SourcePlan {
  const start = Math.round(range.start)
  const seconds = Math.round(range.end) - start
  if (!Number.isSafeInteger(seconds) || seconds < 1 || start < 0) throw new Error('A real edit covers whole seconds, at least one')
  if (!(facts.width > 0) || !(facts.height > 0)) throw new Error('The size of the video could not be read')
  const { width, height } = sourceSize(facts.width, facts.height)
  const frameRate = sourceFrameRate(facts.frameRate)
  const byQuality = Math.round(width * height * frameRate * BITS_PER_PIXEL_FRAME)
  const bySize = Math.floor((TARGET_SOURCE_BYTES * 8) / seconds)
  const bitrate = Math.max(MIN_BITRATE, Math.min(byQuality, bySize))
  return { start, seconds, width, height, frameRate, frames: seconds * frameRate, bitrate, expectedBytes: Math.round((bitrate * seconds) / 8) }
}

/**
 * A stretch of the clip that is not cut from the original but from another
 * file: an earlier edit's finished video. `from` and `to` are seconds of the
 * clip (`to` not included); `at` is where `from` is in that file.
 */
export interface SourceOverlay {
  file: Blob
  from: number
  to: number
  at: number
}

/** Frames in a row that come from one file. `overlay` is its index in the list given, or null for the original. */
export interface FrameRun {
  overlay: number | null
  /** The index of the run's first frame in the output. */
  first: number
  /**
   * The moment each frame is taken from: seconds of the clip for the
   * original, seconds into the file for an overlay.
   */
  times: number[]
}

/**
 * Which file each output frame is taken from, and at what moment, as runs of
 * frames from one file. Every frame of the plan is in exactly one run, in
 * order, so the output has `plan.frames` frames whatever the overlays are.
 * `nudge` is added to every time, so a time on a frame boundary picks the
 * frame that starts there.
 */
export function frameRuns(plan: Pick<SourcePlan, 'start' | 'frames' | 'frameRate'>, overlays: readonly Pick<SourceOverlay, 'from' | 'to' | 'at'>[] = [], nudge = 0): FrameRun[] {
  const frame = 1 / plan.frameRate
  const runs: FrameRun[] = []
  for (let index = 0; index < plan.frames; index++) {
    // Whole frames from a whole start: exact at every second, and steady between.
    const time = plan.start + index * frame
    // A later overlay in the list wins, as a later layer does.
    let overlay: number | null = null
    for (let each = 0; each < overlays.length; each++) if (time >= overlays[each].from - 1e-9 && time < overlays[each].to - 1e-9) overlay = each
    const at = overlay === null ? time : Math.max(0, overlays[overlay].at + (time - overlays[overlay].from))
    const last = runs[runs.length - 1]
    if (last && last.overlay === overlay) last.times.push(at + nudge)
    else runs.push({ overlay, first: index, times: [at + nudge] })
  }
  return runs
}


/**
 * Every reason this file must not be sent as the source the plan describes.
 * Empty means it may. Written to be strict: a file that fails here is never
 * uploaded, so a wrong encode costs nothing.
 */
export function sourceProblems(facts: EncodedFacts, plan: SourcePlan): string[] {
  const problems: string[] = []
  if (facts.container !== 'MP4') problems.push(`The file is ${facts.container ?? 'not a readable video'}, not MP4`)
  if (facts.videoTracks !== 1) problems.push(`The file has ${facts.videoTracks} video tracks, not one`)
  if (facts.videoCodec !== 'avc') problems.push(`The video is ${facts.videoCodec ?? 'unreadable'}, not H.264`)
  if (facts.audioTracks !== 0) problems.push('The file has a sound track')
  if (facts.width !== plan.width || facts.height !== plan.height) problems.push(`The picture is ${facts.width}×${facts.height}, not ${plan.width}×${plan.height}`)
  if (facts.frames !== plan.frames) problems.push(`The file has ${facts.frames} frames, not ${plan.frames} (${plan.seconds} s at ${plan.frameRate} a second)`)
  if (!facts.constantFrameRate) problems.push('The frames are not evenly spaced')
  const frame = 1 / plan.frameRate
  if (Math.abs(facts.frameDuration - frame) > 0.0005) problems.push(`A frame lasts ${facts.frameDuration.toFixed(4)} s, not ${frame.toFixed(4)} s`)
  if (Math.abs(facts.firstTimestamp) > 0.0005) problems.push(`The first frame is at ${facts.firstTimestamp.toFixed(3)} s, not 0`)
  // floor(length) is what is billed: the length must be N to within a fraction of a frame, and never under N.
  if (Math.abs(facts.duration - plan.seconds) > 0.002 || Math.floor(facts.duration + 0.002) !== plan.seconds) {
    problems.push(`The file is ${facts.duration.toFixed(3)} s long, not exactly ${plan.seconds}`)
  }
  if (facts.bytes > MAX_SOURCE_BYTES) problems.push(`The file is ${(facts.bytes / 1_000_000).toFixed(1)} MB; one request takes under ${MAX_SOURCE_BYTES / 1_000_000} MB`)
  if (facts.bytes === 0) problems.push('The file is empty')
  return problems
}

export type { EncodedFacts }

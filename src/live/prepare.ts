/**
 * From "these seconds of this video" to a file that may be sent: read the
 * original, plan, encode, read the result back, and refuse it unless it is
 * exactly what the plan says. The reader and the encoder are passed in, so the
 * order and the refusal are tested with real files and a stand-in encoder.
 */
import { toDataUrl } from '../network/source.ts'
import { frameRateOf } from '../media/probe.ts'
import { planSource, sourceProblems, type EncodedFacts, type SourceOverlay, type SourcePlan } from './sourcePlan.ts'

export interface PrepareDeps {
  probe(file: Blob): Promise<EncodedFacts>
  encode(original: Blob, plan: SourcePlan, options: PrepareOptions): Promise<Blob>
}

export interface PrepareOptions {
  onProgress?(fraction: number): void
  signal?: AbortSignal
  /** Stretches taken from earlier edits' videos and not from the original (see `SourceOverlay`). */
  overlays?: readonly SourceOverlay[]
}

export interface PreparedSource {
  plan: SourcePlan
  /** The encoded file as read back from its own bytes. */
  facts: EncodedFacts
  file: Blob
  /** `data:video/mp4;base64,…`, as the request carries it. */
  dataUrl: string
}

/** Thrown when the encoded file is not what was planned. Nothing was sent. */
export class SourceRefusedError extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(`The cut of the video did not come out right, so nothing was sent: ${problems.join('; ')}.`)
    this.problems = problems
  }
}

export async function prepareSource(
  original: Blob,
  range: { start: number; end: number },
  deps: PrepareDeps,
  options: PrepareOptions = {},
): Promise<PreparedSource> {
  const source = await deps.probe(original)
  if (source.container === null || source.videoTracks === 0) throw new Error('The original video could not be read for cutting. Export it as MP4 (H.264) and open it again.')
  if (range.end > source.firstTimestamp + source.duration + 0.001) {
    throw new Error(`The selection ends at ${range.end} s but the picture ends at ${(source.firstTimestamp + source.duration).toFixed(2)} s. Select earlier seconds.`)
  }
  const plan = planSource({ width: source.width, height: source.height, frameRate: frameRateOf(source) }, range)
  const file = await deps.encode(original, plan, options)
  const facts = await deps.probe(file)
  const problems = sourceProblems(facts, plan)
  if (problems.length > 0) throw new SourceRefusedError(problems)
  return { plan, facts, file, dataUrl: toDataUrl(new Uint8Array(await file.arrayBuffer())) }
}

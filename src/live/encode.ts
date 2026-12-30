/**
 * Cuts the chosen seconds out of the original and encodes them as the plan
 * says. BROWSER ONLY: it decodes and encodes with WebCodecs, which Node does
 * not have, so no test runs this file. What it produces is never trusted: the
 * caller reads the output back (probe.ts) and checks it (sourceProblems)
 * before anything is sent.
 *
 * Library: mediabunny 1.66.8 (MPL-2.0, no runtime dependencies), used for
 * demuxing, WebCodecs decode/encode and MP4 muxing. Its one-call `Conversion`
 * would do the same job, but it decides the frame count itself; here every
 * output frame is asked for by its time, so the file has exactly
 * `plan.frames` frames by construction and not by a rounding rule we would
 * have to trust.
 */
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  CanvasSink,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
  getFirstEncodableVideoCodec,
} from 'mediabunny'
import { frameRuns, type SourceOverlay, type SourcePlan } from './sourcePlan.ts'

/** A hair past each frame's time, so a time that lands on a frame boundary picks the frame that starts there. */
const INTO_FRAME_SECONDS = 0.0001

export interface EncodeOptions {
  /** Called with 0 to 1 as frames are encoded. */
  onProgress?(fraction: number): void
  signal?: AbortSignal
  /**
   * Stretches of the clip taken from an earlier edit's finished video and not
   * from the original, so an edit over an edit builds on it. Left out, every
   * frame is the original's.
   */
  overlays?: readonly SourceOverlay[]
}

/** Thrown when the user stopped the edit while it was still being prepared. Nothing was sent. */
export class EncodeStoppedError extends Error {}

export async function encodeSource(original: Blob, plan: SourcePlan, { onProgress, signal, overlays = [] }: EncodeOptions = {}): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video (no WebCodecs). Use a current Chrome, Edge, Safari or Firefox.')
  const encodable = await getFirstEncodableVideoCodec(['avc'], { width: plan.width, height: plan.height, bitrate: plan.bitrate })
  if (encodable !== 'avc') throw new Error('This browser cannot encode H.264 video, which sellers need.')

  const input = new Input({ source: new BlobSource(original), formats: ALL_FORMATS })
  // One reader for each earlier edit's video, opened when its first frame is wanted.
  const others = new Map<number, Input>()
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('The video has no picture track')
    if (!(await track.canDecode())) throw new Error('This browser cannot decode the video. Export it as MP4 (H.264) and open it again.')

    const target = new BufferTarget()
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
    // One key frame a second keeps the file seekable for the seller's own tools; no sound track is ever added.
    const video = new VideoSampleSource({ codec: 'avc', bitrate: plan.bitrate, keyFrameInterval: 1 })
    output.addVideoTrack(video, { frameRate: plan.frameRate })
    await output.start()

    const frame = 1 / plan.frameRate
    let index = 0
    // Each run of frames comes from one file: the original, or an earlier edit's video where one lies over these seconds.
    for (const run of frameRuns(plan, overlays, INTO_FRAME_SECONDS)) {
      let from = track
      let times = run.times
      if (run.overlay !== null) {
        let other = others.get(run.overlay)
        if (!other) {
          other = new Input({ source: new BlobSource(overlays[run.overlay].file), formats: ALL_FORMATS })
          others.set(run.overlay, other)
        }
        const earlier = await other.getPrimaryVideoTrack()
        if (!earlier || !(await earlier.canDecode())) throw new Error('An earlier edit under these seconds could not be read in this browser.')
        // Its own clock, and never past its last frame: a result a few frames short of its seconds holds its last picture.
        const [begins, length] = [await earlier.getFirstTimestamp(), await earlier.computeDuration()]
        times = run.times.map((time) => Math.min(begins + time, Math.max(begins, length - frame + INTO_FRAME_SECONDS)))
        from = earlier
      }
      // Rotation and scaling are baked into the pixels, so the file needs no display metadata.
      const frames = new CanvasSink(from, { width: plan.width, height: plan.height, fit: 'fill', poolSize: 2 })
      let inRun = 0
      for await (const picture of frames.canvasesAtTimestamps(times)) {
        if (signal?.aborted) {
          await output.cancel()
          throw new EncodeStoppedError('Stopped before anything was sent.')
        }
        if (!picture) throw new Error(`The video has no picture at ${times[inRun].toFixed(2)} s`)
        const sample = new VideoSample(picture.canvas, { timestamp: index * frame, duration: frame })
        try {
          await video.add(sample)
        } finally {
          sample.close()
        }
        index += 1
        inRun += 1
        onProgress?.(index / plan.frames)
      }
    }
    await output.finalize()
    if (!target.buffer) throw new Error('The encoder produced no file')
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    input.dispose()
    for (const other of others.values()) other.dispose()
  }
}

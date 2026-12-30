/**
 * A video or a sound file the user gives the Video page, made ready to travel
 * inside a request. Only containers are read and rewritten (no decoding, no
 * encoding), so this runs the same in a browser and in Node, and the tests run
 * it on real files.
 *
 * Why a video is rewritten at all: a seller measures the file to check the
 * length it is paid for, and reads only a regular MP4 (not a fragmented one,
 * not a MOV). The strictest seller seen also refuses a source with a sound
 * track, so the sound is left out, as the editor leaves it out. It is copied
 * back onto a silent edit or upscale when the result arrives (`restoreSound`
 * in `src/media/sound.ts`).
 */
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } from 'mediabunny'
import { probeVideo } from '../media/probe.ts'
import { MAX_SOURCE_BYTES } from '../network/source.ts'
import { megabytes } from '../lib/format.ts'

/** The largest sound file a request carries. Ours: the video and the pictures travel in the same request. */
export const MAX_AUDIO_BYTES = 8 * 1000 * 1000

export interface ReadClip {
  /** A regular MP4 with the picture track only. */
  file: Blob
  /** What a seller measures: the length in whole seconds, rounded down. */
  seconds: number
  width: number
  height: number
}

export interface ReadSound {
  /** The same bytes, typed `audio/mpeg` or `audio/wav` so the data URL says what it is. */
  file: Blob
  seconds: number
}

/** Sellers read H.264 and H.265; anything else is refused there, so it is refused here first. */
const SENDABLE_CODECS = ['avc', 'hevc']

/**
 * Ready a video for a request, or throw the one plain reason it cannot be
 * sent. Nothing is re-encoded: the picture track is copied into a new MP4.
 */
export async function readClip(original: Blob): Promise<ReadClip> {
  const facts = await probeVideo(original)
  if (facts.container === null || facts.videoTracks === 0) throw new Error('That file could not be read as a video. Use an MP4 with H.264 video.')
  if (!facts.videoCodec || !SENDABLE_CODECS.includes(facts.videoCodec)) {
    throw new Error('Sellers read only H.264 or H.265 video. Export the video as MP4 (H.264) and add it again.')
  }
  if (facts.duration < 1) throw new Error('The video must be at least one second long.')

  const input = new Input({ source: new BlobSource(original), formats: ALL_FORMATS })
  let file: Blob
  try {
    const target = new BufferTarget()
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
    const conversion = await Conversion.init({ input, output, audio: { discard: true }, showWarnings: false })
    if (!conversion.isValid) throw new Error('The video could not be repacked as a plain MP4. Export it as MP4 (H.264) and add it again.')
    await conversion.execute()
    if (!target.buffer) throw new Error('The video could not be repacked as a plain MP4.')
    file = new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    input.dispose()
  }

  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error(`This video is ${megabytes(file.size)}. It must be under ${MAX_SOURCE_BYTES / 1_000_000} MB to fit in one request.`)
  }
  // Read back from its own bytes: what is sent is what is measured.
  const sent = await probeVideo(file)
  if (sent.container !== 'MP4' || sent.videoTracks !== 1 || sent.audioTracks !== 0 || !sent.videoCodec || !SENDABLE_CODECS.includes(sent.videoCodec)) {
    throw new Error('The video did not come out as a plain MP4, so it was not added. Export it as MP4 (H.264) and add it again.')
  }
  const seconds = Math.floor(sent.duration)
  if (seconds < 1) throw new Error('The video must be at least one second long.')
  return { file, seconds, width: sent.width, height: sent.height }
}

function isWav(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WAVE'
}

function isMp3(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0
}

/** A sound file that was read and found unusable: its message is already the plain reason. */
class SoundProblem extends Error {}

/**
 * Ready a sound file for a request, or throw the one plain reason it cannot
 * be sent. A seller measures only MP3 and WAV, and goes by the bytes, not by
 * the file's name.
 */
export async function readSound(original: Blob): Promise<ReadSound> {
  if (original.size > MAX_AUDIO_BYTES) throw new Error(`That sound file is ${megabytes(original.size)}. Use one under ${MAX_AUDIO_BYTES / 1_000_000} MB.`)
  const head = new Uint8Array(await original.slice(0, 12).arrayBuffer())
  const type = isWav(head) ? 'audio/wav' : isMp3(head) ? 'audio/mpeg' : null
  if (!type) throw new Error('The sound must be an MP3 or WAV file. Sellers measure no other kind.')
  const input = new Input({ source: new BlobSource(original), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track) throw new SoundProblem('That file has no sound in it.')
    const seconds = Math.floor(await track.computeDuration())
    if (seconds < 1) throw new SoundProblem('The sound must be at least one second long.')
    return { file: new Blob([original], { type }), seconds }
  } catch (cause) {
    if (cause instanceof SoundProblem) throw cause
    throw new Error('That sound file could not be read. Use an MP3 or WAV file.')
  } finally {
    input.dispose()
  }
}

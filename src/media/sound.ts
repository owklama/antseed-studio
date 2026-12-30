/**
 * Puts the original's sound back on a result that came back silent. A source
 * video travels without its sound (the strictest seller refuses a sound
 * track), so an edit or an upscale of it has none unless the model makes its
 * own. The sound never left this browser: here it is copied from the original
 * onto the result, with no seller involved and nothing re-encoded.
 *
 * Only containers are read and rewritten (no decoding, no encoding), so this
 * runs the same in a browser and in Node, and the tests run it on real files.
 * It never throws and never makes a result worse: anything it is not sure of
 * comes back as "left as it is", with the reason.
 */
import { ALL_FORMATS, BlobSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output } from 'mediabunny'
import { probeVideo } from './probe.ts'

export type SoundOutcome =
  /** The result with the original's sound on it. */
  | { kind: 'added'; file: Blob }
  /**
   * The result is left as it is.
   * - `has-sound`: the model made its own.
   * - `no-sound`: the original has none to give.
   * - `length`: the result is not as long as the seconds it was made from, so the sound would not line up.
   * - `unreadable`: one of the files could not be read, or the copy did not come out right.
   */
  | { kind: 'kept'; why: 'has-sound' | 'no-sound' | 'length' | 'unreadable' }

/** How far a result's length may be from its source's and still take its sound: a quarter second, or 3% on a long clip. */
export function lengthsMatch(resultSeconds: number, sourceSeconds: number): boolean {
  return Math.abs(resultSeconds - sourceSeconds) <= Math.max(0.25, sourceSeconds * 0.03)
}

/**
 * `range` is the seconds of the original the result was made from; left out,
 * it is the whole original. The sound is copied only when the result has none
 * and is as long as those seconds.
 */
export async function restoreSound(result: Blob, original: Blob, range?: { start: number; end: number }): Promise<SoundOutcome> {
  const made = new Input({ source: new BlobSource(result), formats: ALL_FORMATS })
  const from = new Input({ source: new BlobSource(original), formats: ALL_FORMATS })
  try {
    const picture = await made.getPrimaryVideoTrack()
    if (!picture) return { kind: 'kept', why: 'unreadable' }
    if ((await made.getAudioTracks()).length > 0) return { kind: 'kept', why: 'has-sound' }
    const sound = await from.getPrimaryAudioTrack().catch(() => null)
    if (!sound) return { kind: 'kept', why: 'no-sound' }

    const pictureStart = await picture.getFirstTimestamp()
    const length = (await picture.computeDuration()) - pictureStart
    const whole = await from.getPrimaryVideoTrack()
    const start = range?.start ?? (whole ? await whole.getFirstTimestamp() : await sound.getFirstTimestamp())
    const end = range?.end ?? (whole ? await whole.computeDuration() : await sound.computeDuration())
    if (!(length > 0) || !lengthsMatch(length, end - start)) return { kind: 'kept', why: 'length' }

    const format = new Mp4OutputFormat({ fastStart: 'in-memory' })
    const [pictureCodec, soundCodec, pictureConfig, soundConfig] = await Promise.all([picture.getCodec(), sound.getCodec(), picture.getDecoderConfig(), sound.getDecoderConfig()])
    if (!pictureCodec || !soundCodec || !pictureConfig || !soundConfig) return { kind: 'kept', why: 'unreadable' }
    if (!format.getSupportedVideoCodecs().includes(pictureCodec) || !format.getSupportedAudioCodecs().includes(soundCodec)) return { kind: 'kept', why: 'unreadable' }

    const target = new BufferTarget()
    const output = new Output({ format, target })
    const pictureOut = new EncodedVideoPacketSource(pictureCodec)
    const soundOut = new EncodedAudioPacketSource(soundCodec)
    output.addVideoTrack(pictureOut, { rotation: await picture.getRotation() })
    output.addAudioTrack(soundOut)
    await output.start()

    const copyPicture = async () => {
      let first = true
      for await (const packet of new EncodedPacketSink(picture).packets()) {
        await pictureOut.add(packet.clone({ timestamp: packet.timestamp - pictureStart }), first ? { decoderConfig: pictureConfig } : undefined)
        first = false
      }
      pictureOut.close()
    }
    const copySound = async () => {
      const packets = new EncodedPacketSink(sound)
      let first = true
      // From the packet that holds the first second wanted (or the track's first, when the sound starts later).
      let packet = (await packets.getPacket(start)) ?? (await packets.getFirstPacket())
      while (packet && packet.timestamp < end) {
        const at = packet.timestamp - start
        // A packet that begins before the cut would land before zero; the next one is a few hundredths of a second on.
        if (at >= 0 && at < length) {
          await soundOut.add(packet.clone({ timestamp: at }), first ? { decoderConfig: soundConfig } : undefined)
          first = false
        }
        packet = await packets.getNextPacket(packet)
      }
      soundOut.close()
      return !first
    }
    const [, copied] = await Promise.all([copyPicture(), copySound()])
    if (!copied) {
      await output.cancel().catch(() => {})
      return { kind: 'kept', why: 'no-sound' }
    }
    await output.finalize()
    if (!target.buffer) return { kind: 'kept', why: 'unreadable' }
    const file = new Blob([target.buffer], { type: 'video/mp4' })

    // Read back from its own bytes: the picture must be exactly the result's, or the result is kept as it came.
    const [before, after] = await Promise.all([probeVideo(result), probeVideo(file)])
    const same = after.container === 'MP4' && after.videoTracks === 1 && after.audioTracks === 1 && after.frames === before.frames && after.width === before.width && after.height === before.height && Math.abs(after.duration - before.duration) < 0.01
    return same ? { kind: 'added', file } : { kind: 'kept', why: 'unreadable' }
  } catch {
    return { kind: 'kept', why: 'unreadable' }
  } finally {
    made.dispose()
    from.dispose()
  }
}

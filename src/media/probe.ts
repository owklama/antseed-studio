/**
 * Reads a video file's own bytes and reports what it really is. Used twice:
 * on the original, to plan the encode, and on the encoder's output, to decide
 * whether it may be sent. It only parses the container (no decoding), so it
 * runs the same in a browser and in Node, and the tests run it on real files.
 */
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input } from 'mediabunny'

/** What a file really is, as read back from its own bytes. */
export interface EncodedFacts {
  /** The container's name as the reader gives it ("MP4"), or null when it is not a readable video file. */
  container: string | null
  /** "avc" for H.264; null when there is no video track. */
  videoCodec: string | null
  videoTracks: number
  audioTracks: number
  width: number
  height: number
  /** Number of video frames in the file. */
  frames: number
  /** Seconds from the first frame's start to the last frame's end. */
  duration: number
  /** Seconds at which the first frame is shown. */
  firstTimestamp: number
  /** True when every frame lasts the same time. */
  constantFrameRate: boolean
  /** How long one frame lasts, in seconds (the shortest, if they differ). */
  frameDuration: number
  bytes: number
}

const NOT_A_VIDEO: Omit<EncodedFacts, 'bytes'> = {
  container: null,
  videoCodec: null,
  videoTracks: 0,
  audioTracks: 0,
  width: 0,
  height: 0,
  frames: 0,
  duration: 0,
  firstTimestamp: 0,
  constantFrameRate: false,
  frameDuration: 0,
}

/** Never throws: a file that cannot be read comes back with `container: null`. */
export async function probeVideo(file: Blob): Promise<EncodedFacts> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const format = await input.getFormat()
    const [videoTracks, audioTracks] = await Promise.all([input.getVideoTracks(), input.getAudioTracks()])
    const track = videoTracks[0]
    if (!track) return { ...NOT_A_VIDEO, container: format.name, audioTracks: audioTracks.length, bytes: file.size }

    let frames = 0
    let shortest = Number.POSITIVE_INFINITY
    let longest = 0
    let first = Number.POSITIVE_INFINITY
    let end = 0
    // Metadata only: frame times and lengths, without loading the pictures.
    for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
      frames += 1
      shortest = Math.min(shortest, packet.duration)
      longest = Math.max(longest, packet.duration)
      first = Math.min(first, packet.timestamp)
      end = Math.max(end, packet.timestamp + packet.duration)
    }
    const [videoCodec, width, height] = await Promise.all([track.getCodec(), track.getDisplayWidth(), track.getDisplayHeight()])
    return {
      container: format.name,
      videoCodec,
      videoTracks: videoTracks.length,
      audioTracks: audioTracks.length,
      width,
      height,
      frames,
      duration: frames === 0 ? 0 : end - first,
      firstTimestamp: frames === 0 ? 0 : first,
      // Container timescales round a frame's length by a tick or two.
      constantFrameRate: frames > 0 && longest - shortest < 0.0005,
      frameDuration: frames === 0 ? 0 : shortest,
      bytes: file.size,
    }
  } catch {
    return { ...NOT_A_VIDEO, bytes: file.size }
  } finally {
    input.dispose()
  }
}

/** The original's frame rate (frames over the time they span), or null when it cannot be read. */
export function frameRateOf(facts: Pick<EncodedFacts, 'frames' | 'duration'>): number | null {
  return facts.frames > 1 && facts.duration > 0 ? facts.frames / facts.duration : null
}

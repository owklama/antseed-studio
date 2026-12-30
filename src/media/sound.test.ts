import { readFile } from 'node:fs/promises'
import { ALL_FORMATS, BlobSource, Input } from 'mediabunny'
import { describe, expect, it } from 'vitest'
import { probeVideo } from './probe.ts'
import { lengthsMatch, restoreSound } from './sound.ts'

const video = async (name: string) => new Blob([await readFile(new URL(`./fixtures/${name}`, import.meta.url))], { type: 'video/mp4' })

/** The length of the sound in a file, in seconds. */
async function soundSeconds(file: Blob): Promise<number> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    return track ? (await track.computeDuration()) - (await track.getFirstTimestamp()) : 0
  } finally {
    input.dispose()
  }
}

describe('putting the original sound back on a result', () => {
  it('copies the sound onto a silent result of the same length, and leaves the picture exactly as it was', async () => {
    const [result, original] = await Promise.all([video('good-2s.mp4'), video('with-sound.mp4')])
    const before = await probeVideo(result)
    expect(before.audioTracks).toBe(0)
    const outcome = await restoreSound(result, original)
    if (outcome.kind !== 'added') throw new Error(`kept: ${outcome.why}`)
    expect(outcome.file.type).toBe('video/mp4')
    const after = await probeVideo(outcome.file)
    expect(after).toMatchObject({ container: 'MP4', videoCodec: before.videoCodec, videoTracks: 1, audioTracks: 1, frames: before.frames, width: before.width, height: before.height })
    expect(await soundSeconds(outcome.file)).toBeGreaterThan(1.9)
  })

  it('copies only the seconds the result was made from', async () => {
    const [result, original] = await Promise.all([video('good-2s.mp4'), video('with-sound.mp4')])
    // A 2 s result cannot have been made from 1 s of the original.
    expect(await restoreSound(result, original, { start: 0, end: 1 })).toEqual({ kind: 'kept', why: 'length' })
    const outcome = await restoreSound(result, original, { start: 0, end: 2 })
    expect(outcome.kind).toBe('added')
  })

  it('leaves a result that has its own sound, and one whose original has none', async () => {
    const [silent, loud] = await Promise.all([video('good-2s.mp4'), video('with-sound.mp4')])
    expect(await restoreSound(loud, loud)).toEqual({ kind: 'kept', why: 'has-sound' })
    expect(await restoreSound(silent, silent)).toEqual({ kind: 'kept', why: 'no-sound' })
  })

  it('leaves a result of another length, and never throws on a file it cannot read', async () => {
    const [longer, original] = await Promise.all([video('original-2997.mp4'), video('with-sound.mp4')])
    expect(await restoreSound(longer, original)).toEqual({ kind: 'kept', why: 'length' })
    expect(await restoreSound(new Blob(['not a video']), original)).toEqual({ kind: 'kept', why: 'unreadable' })
    expect(await restoreSound(await video('good-2s.mp4'), new Blob(['not a video']))).toEqual({ kind: 'kept', why: 'no-sound' })
  })

  it('allows a quarter second, or 3% on a long clip', () => {
    expect(lengthsMatch(5.04, 5)).toBe(true)
    expect(lengthsMatch(5.3, 5)).toBe(false)
    expect(lengthsMatch(30.8, 30)).toBe(true)
    expect(lengthsMatch(8, 5)).toBe(false)
  })
})

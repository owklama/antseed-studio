import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { probeVideo } from '../media/probe.ts'
import { MAX_AUDIO_BYTES, readClip, readSound } from './media.ts'

const video = async (name: string) => new Blob([await readFile(new URL(`../media/fixtures/${name}`, import.meta.url))], { type: 'video/mp4' })
const sound = async (name: string, type = '') => new Blob([await readFile(new URL(`./fixtures/${name}`, import.meta.url))], { type })

describe('a video for a request', () => {
  it('comes out as a plain MP4 with the picture only, measured in whole seconds', async () => {
    const clip = await readClip(await video('with-sound.mp4'))
    expect(clip).toMatchObject({ seconds: 2, width: 160, height: 90 })
    expect(clip.file.type).toBe('video/mp4')
    expect(await probeVideo(clip.file)).toMatchObject({ container: 'MP4', videoCodec: 'avc', videoTracks: 1, audioTracks: 0, frames: 48 })
  })

  it('rounds the length down, as a seller does', async () => {
    // 90 frames at 29.97 a second: 3.003 s.
    expect((await readClip(await video('original-2997.mp4'))).seconds).toBe(3)
    // 47 frames at 24 a second: 1.958 s.
    expect((await readClip(await video('one-frame-short.mp4'))).seconds).toBe(1)
  })

  it('takes a video in another container, and repacks it', async () => {
    const clip = await readClip(await video('not-mp4.mkv'))
    expect(clip.seconds).toBe(2)
    expect((await probeVideo(clip.file)).container).toBe('MP4')
  })

  it('refuses a codec sellers do not read, and a file that is no video', async () => {
    await expect(readClip(await video('not-h264.mp4'))).rejects.toThrow('Sellers read only H.264 or H.265 video')
    await expect(readClip(new Blob(['not a video at all'], { type: 'video/mp4' }))).rejects.toThrow('could not be read as a video')
    await expect(readClip(await sound('voice-3s.wav'))).rejects.toThrow('could not be read as a video')
  })
})

describe('a sound for a request', () => {
  it('measures a WAV and an MP3 in whole seconds, and types them by their bytes', async () => {
    const wav = await readSound(await sound('voice-3s.wav', 'application/octet-stream'))
    expect(wav.seconds).toBe(3)
    expect(wav.file.type).toBe('audio/wav')
    const mp3 = await readSound(await sound('voice-2s.mp3'))
    expect(mp3.seconds).toBe(2)
    expect(mp3.file.type).toBe('audio/mpeg')
  })

  it('refuses anything that is not MP3 or WAV, and a file that is too large', async () => {
    await expect(readSound(await video('with-sound.mp4'))).rejects.toThrow('must be an MP3 or WAV file')
    await expect(readSound(new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)]))).rejects.toThrow('Use one under 8 MB')
  })
})

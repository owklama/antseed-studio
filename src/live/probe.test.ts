import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { prepareSource, SourceRefusedError } from './prepare.ts'
import { frameRateOf, probeVideo } from '../media/probe.ts'
import { planSource, sourceProblems, type SourcePlan } from './sourcePlan.ts'

/** Real files made with ffmpeg; see fixtures/README.md. */
const fixture = (name: string) => new Blob([readFileSync(new URL(`../media/fixtures/${name}`, import.meta.url))])
const plan = planSource({ width: 160, height: 90, frameRate: 24 }, { start: 0, end: 2 })
const check = async (name: string) => sourceProblems(await probeVideo(fixture(name)), plan)

describe('reading a real file', () => {
  it('reports container, codec, tracks, size, frames and length', async () => {
    expect(await probeVideo(fixture('good-2s.mp4'))).toEqual({
      container: 'MP4',
      videoCodec: 'avc',
      videoTracks: 1,
      audioTracks: 0,
      width: 160,
      height: 90,
      frames: 48,
      duration: 2,
      firstTimestamp: 0,
      constantFrameRate: true,
      frameDuration: 1 / 24,
      bytes: 5870,
    })
  })

  it('reads the frame rate of an original, 29.97 included', async () => {
    const facts = await probeVideo(fixture('original-2997.mp4'))
    expect(frameRateOf(facts)).toBeCloseTo(29.97, 2)
    expect(frameRateOf({ frames: 1, duration: 0.04 })).toBeNull()
  })

  it('says so when the bytes are not a video, without throwing', async () => {
    expect(await probeVideo(new Blob([new Uint8Array(2000)]))).toMatchObject({ container: null, videoTracks: 0, frames: 0, bytes: 2000 })
  })
})

describe('what may be sent, judged on real files', () => {
  it('accepts the file an encode must look like', async () => {
    expect(await check('good-2s.mp4')).toEqual([])
  })

  it('refuses a file with a sound track', async () => {
    expect(await check('with-sound.mp4')).toEqual(['The file has a sound track'])
  })

  it('refuses a file one frame short of the whole seconds', async () => {
    const problems = await check('one-frame-short.mp4')
    expect(problems).toContain('The file has 47 frames, not 48 (2 s at 24 a second)')
    expect(problems.join(' ')).toMatch(/1\.958 s long, not exactly 2/)
  })

  it('refuses unevenly spaced frames', async () => {
    expect(await check('uneven-frames.mp4')).toContain('The frames are not evenly spaced')
  })

  it('refuses video that is not H.264', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await check('not-h264.mp4')).join(' ')).toMatch(/not H\.264/)
    vi.restoreAllMocks()
  })

  it('refuses a container that is not MP4', async () => {
    expect((await check('not-mp4.mkv')).join(' ')).toMatch(/The file is Matroska, not MP4/)
  })
})

describe('preparing a source', () => {
  const probe = probeVideo
  const original = fixture('original-2997.mp4')

  it('plans from the original, encodes, and hands back the file only when it checks out', async () => {
    const encode = vi.fn(async () => fixture('good-2s.mp4'))
    // The stand-in encoder returns a 24 fps file, so plan against a 24 fps original.
    const prepared = await prepareSource(fixture('good-2s.mp4'), { start: 0, end: 2 }, { probe, encode })
    expect(encode).toHaveBeenCalledTimes(1)
    expect(prepared.plan).toMatchObject({ start: 0, seconds: 2, width: 160, height: 90, frameRate: 24, frames: 48 })
    expect(prepared.facts.frames).toBe(48)
    expect(prepared.dataUrl.startsWith('data:video/mp4;base64,AAAA')).toBe(true)
    expect(prepared.file.size).toBe(5870)
  })

  it('rounds a 29.97 original to 30 frames a second', async () => {
    const plans: SourcePlan[] = []
    const encode = async (_original: Blob, planned: SourcePlan) => (plans.push(planned), fixture('good-2s.mp4'))
    await expect(prepareSource(original, { start: 0, end: 2 }, { probe, encode })).rejects.toBeInstanceOf(SourceRefusedError)
    expect(plans).toMatchObject([{ frameRate: 30, frames: 60 }])
  })

  it('refuses the encoder output when it is not the plan, naming every problem', async () => {
    const encode = async () => fixture('with-sound.mp4')
    const failure = await prepareSource(fixture('good-2s.mp4'), { start: 0, end: 2 }, { probe, encode }).catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(SourceRefusedError)
    expect((failure as SourceRefusedError).problems).toEqual(['The file has a sound track'])
    expect((failure as Error).message).toMatch(/nothing was sent/)
  })

  it('refuses before encoding when the selection runs past the picture', async () => {
    const encode = vi.fn(async () => fixture('good-2s.mp4'))
    await expect(prepareSource(fixture('good-2s.mp4'), { start: 1, end: 3 }, { probe, encode })).rejects.toThrow(/picture ends at 2\.00 s/)
    expect(encode).not.toHaveBeenCalled()
  })

  it('refuses an original it cannot read', async () => {
    const encode = vi.fn(async () => fixture('good-2s.mp4'))
    await expect(prepareSource(new Blob([new Uint8Array(500)]), { start: 0, end: 2 }, { probe, encode })).rejects.toThrow(/could not be read/)
    expect(encode).not.toHaveBeenCalled()
  })
})

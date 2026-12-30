import { describe, expect, it } from 'vitest'
import { MAX_SOURCE_BYTES } from '../network/source.ts'
import { MAX_SOURCE_SIDE, TARGET_SOURCE_BYTES, frameRuns, planSource, sourceFrameRate, sourceProblems, sourceSize, type EncodedFacts } from './sourcePlan.ts'

describe('the size of the source', () => {
  it('keeps a video that already fits, and never scales up', () => {
    expect(sourceSize(1280, 720)).toEqual({ width: 1280, height: 720 })
    expect(sourceSize(854, 480)).toEqual({ width: 854, height: 480 })
    expect(sourceSize(320, 240)).toEqual({ width: 320, height: 240 })
  })

  it('scales the long side down to 1280, keeping the shape and even sides', () => {
    expect(sourceSize(1920, 1080)).toEqual({ width: 1280, height: 720 })
    expect(sourceSize(3840, 2160)).toEqual({ width: 1280, height: 720 })
    expect(sourceSize(1080, 1920)).toEqual({ width: 720, height: 1280 })
    expect(sourceSize(2048, 858)).toEqual({ width: 1280, height: 536 })
  })

  it('makes odd sides even', () => {
    const size = sourceSize(853, 479)
    expect(size.width % 2).toBe(0)
    expect(size.height % 2).toBe(0)
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(MAX_SOURCE_SIDE)
  })
})

describe('the frame rate of the source', () => {
  it('is a whole rate near the original', () => {
    expect(sourceFrameRate(24)).toBe(24)
    expect(sourceFrameRate(23.976)).toBe(24)
    expect(sourceFrameRate(29.97)).toBe(30)
    expect(sourceFrameRate(25)).toBe(25)
  })

  it('halves high rates, and lifts very low ones', () => {
    expect(sourceFrameRate(60)).toBe(30)
    expect(sourceFrameRate(59.94)).toBe(30)
    expect(sourceFrameRate(50)).toBe(25)
    expect(sourceFrameRate(120)).toBe(30)
    expect(sourceFrameRate(8)).toBe(12)
  })

  it('falls back to 24 when the original does not say', () => {
    expect(sourceFrameRate(null)).toBe(24)
    expect(sourceFrameRate(0)).toBe(24)
    expect(sourceFrameRate(Number.NaN)).toBe(24)
  })
})

describe('planning the source', () => {
  it('asks for exactly seconds × rate frames', () => {
    const plan = planSource({ width: 1280, height: 720, frameRate: 24 }, { start: 2, end: 7 })
    expect(plan).toMatchObject({ start: 2, seconds: 5, width: 1280, height: 720, frameRate: 24, frames: 120 })
    expect(planSource({ width: 1920, height: 1080, frameRate: 29.97 }, { start: 0, end: 3 }).frames).toBe(90)
  })

  it('keeps the file well under the request limit, however long the cut', () => {
    for (const seconds of [2, 5, 20, 45]) {
      const plan = planSource({ width: 3840, height: 2160, frameRate: 60 }, { start: 0, end: seconds })
      expect(plan.expectedBytes).toBeLessThanOrEqual(TARGET_SOURCE_BYTES)
      expect(plan.expectedBytes).toBeLessThan(MAX_SOURCE_BYTES * 0.7)
      expect(plan.expectedBytes).toBe(Math.round((plan.bitrate * seconds) / 8))
    }
  })

  it('lowers the bitrate for a long cut and not for a short one', () => {
    const short = planSource({ width: 1280, height: 720, frameRate: 30 }, { start: 0, end: 5 })
    const long = planSource({ width: 1280, height: 720, frameRate: 30 }, { start: 0, end: 45 })
    expect(short.bitrate).toBe(Math.round(1280 * 720 * 30 * 0.14))
    expect(long.bitrate).toBe(Math.floor((TARGET_SOURCE_BYTES * 8) / 45))
    expect(long.bitrate).toBeLessThan(short.bitrate)
  })

  it('refuses a range that is not whole seconds long, or a video with no size', () => {
    expect(() => planSource({ width: 1280, height: 720, frameRate: 24 }, { start: 3, end: 3 })).toThrow(/whole seconds/)
    expect(() => planSource({ width: 0, height: 720, frameRate: 24 }, { start: 0, end: 5 })).toThrow(/size/)
  })
})

describe('checking an encoded file against its plan', () => {
  const plan = planSource({ width: 160, height: 90, frameRate: 24 }, { start: 0, end: 2 })
  const good: EncodedFacts = {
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
  }

  it('passes a file that is exactly the plan', () => {
    expect(sourceProblems(good, plan)).toEqual([])
  })

  it.each<[string, Partial<EncodedFacts>, RegExp]>([
    ['another container', { container: 'Matroska' }, /not MP4/],
    ['an unreadable file', { container: null, videoTracks: 0, videoCodec: null, frames: 0, duration: 0 }, /not a readable video/],
    ['another codec', { videoCodec: 'hevc' }, /not H\.264/],
    ['a sound track', { audioTracks: 1 }, /sound track/],
    ['another size', { width: 162 }, /162×90, not 160×90/],
    ['a frame short', { frames: 47, duration: 47 / 24 }, /47 frames, not 48/],
    ['a frame over', { frames: 49, duration: 49 / 24 }, /49 frames, not 48/],
    ['uneven frames', { constantFrameRate: false }, /not evenly spaced/],
    ['another frame rate', { frameDuration: 1 / 25 }, /A frame lasts/],
    ['a late first frame', { firstTimestamp: 0.0417 }, /first frame/],
    ['a length a hair under the whole second', { duration: 1.99 }, /not exactly 2/],
    ['a file over the request limit', { bytes: MAX_SOURCE_BYTES + 1 }, /MB/],
    ['an empty file', { bytes: 0 }, /empty/],
  ])('refuses %s', (_name, change, message) => {
    const problems = sourceProblems({ ...good, ...change }, plan)
    expect(problems.join('; ')).toMatch(message)
  })
})

describe('which file each frame is cut from', () => {
  const plan = planSource({ width: 1280, height: 720, frameRate: 24 }, { start: 2, end: 7 })

  it('is the original throughout when nothing lies over the seconds', () => {
    const runs = frameRuns(plan)
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({ overlay: null, first: 0 })
    expect(runs[0].times).toHaveLength(120)
    expect(runs[0].times[0]).toBe(2)
    expect(runs[0].times[24]).toBeCloseTo(3, 9)
  })

  it('takes the covered seconds from the earlier edit, at that edit’s own time, and keeps every frame', () => {
    // An earlier edit of seconds 0 to 5 lies over 2 to 5 of this selection.
    const runs = frameRuns(plan, [{ from: 2, to: 5, at: 2 }], 0.0001)
    expect(runs.map((run) => [run.overlay, run.first, run.times.length])).toEqual([
      [0, 0, 72],
      [null, 72, 48],
    ])
    expect(runs[0].times[0]).toBeCloseTo(2.0001, 9)
    expect(runs[1].times[0]).toBeCloseTo(5.0001, 9)
    expect(runs.reduce((sum, run) => sum + run.times.length, 0)).toBe(plan.frames)
  })

  it('returns to the original between two earlier edits, and lets a later one win', () => {
    const runs = frameRuns(plan, [
      { from: 2, to: 3, at: 0 },
      { from: 4, to: 7, at: 0 },
      { from: 6, to: 7, at: 0 },
    ])
    expect(runs.map((run) => [run.overlay, run.times.length])).toEqual([
      [0, 24],
      [null, 24],
      [1, 48],
      [2, 24],
    ])
    expect(runs[3].times[0]).toBeCloseTo(0, 9)
  })
})


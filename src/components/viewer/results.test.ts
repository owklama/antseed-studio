import { describe, expect, it } from 'vitest'
import { liveLayer } from '../../live/testLayer'
import type { EditLayer } from '../../studio/types'
import {
  CATCH_UP_RATE,
  FALL_BACK_RATE,
  SEEK_NOT_CHASE_SECONDS,
  LINGER_SECONDS,
  MAX_RESULT_VIDEOS,
  PLAY_DRIFT_SECONDS,
  PRELOAD_LEAD_SECONDS,
  SETTLED_SECONDS,
  hasResult,
  nearKey,
  parseNear,
  resultLayerAt,
  resultStep,
  resultTime,
  resultsNear,
  type ResultPlayer,
} from './results'

/** A delivered real edit over seconds 2 to 7, with its video here. */
const real = (id: string, layer: Partial<EditLayer> = {}) => liveLayer(id, { resultUrl: `blob:${id}` }, layer)
/** A sample edit: the same strip with nothing real behind it. */
const sample = (id: string, layer: Partial<EditLayer> = {}): EditLayer => {
  const made = real(id, layer)
  delete made.live
  return made
}
const shown = (layers: EditLayer[], time: number) => resultLayerAt(layers, time)?.id ?? null

describe('hasResult', () => {
  it('is true only for a delivered real edit whose video is in this browser', () => {
    expect(hasResult(real('a'))).toBe(true)
    // Delivered, but the address has not been made again since the page loaded.
    expect(hasResult(liveLayer('a'))).toBe(false)
    expect(hasResult(liveLayer('a', { phase: 'downloading', resultUrl: null }))).toBe(false)
    expect(hasResult(liveLayer('a', { phase: 'failed', resultUrl: null }))).toBe(false)
    expect(hasResult(sample('a'))).toBe(false)
  })
})

describe('resultLayerAt', () => {
  it('is the real edit covering the moment, its end not included', () => {
    const layers = [real('a')]
    expect(shown(layers, 2)).toBe('a')
    expect(shown(layers, 6.99)).toBe('a')
    expect(shown(layers, 7)).toBeNull()
    expect(shown(layers, 1.99)).toBeNull()
    expect(shown([], 3)).toBeNull()
  })

  it('never shows a hidden edit, and shows what is under it instead', () => {
    expect(shown([real('a', { enabled: false })], 3)).toBeNull()
    const layers = [real('under'), real('over', { track: 1, enabled: false })]
    expect(shown(layers, 3)).toBe('under')
  })

  it('goes by the trimmed seconds, not the seconds that were paid for', () => {
    const trimmed = [real('a', { start: 4, end: 6, fullStart: 2, fullEnd: 7 })]
    expect(shown(trimmed, 3)).toBeNull()
    expect(shown(trimmed, 4)).toBe('a')
    expect(shown(trimmed, 5.9)).toBe('a')
    expect(shown(trimmed, 6)).toBeNull()
  })

  it('shows the topmost of overlapping edits: the highest row, then the newest', () => {
    const rows = [real('low', { track: 0, createdAt: 9_000 }), real('high', { track: 2, createdAt: 1_000 }), real('mid', { track: 1 })]
    expect(shown(rows, 3)).toBe('high')
    const sameRow = [real('old', { createdAt: 1_000 }), real('new', { createdAt: 2_000 })]
    expect(shown(sameRow, 3)).toBe('new')
    expect(shown([...sameRow].reverse(), 3)).toBe('new')
    // Made in the same instant: the later one in the project.
    expect(shown([real('first'), real('second')], 3)).toBe('second')
  })

  it('looks past edits with no video: samples, ones still being made, failed ones', () => {
    const layers = [
      real('done', { track: 0 }),
      liveLayer('making', { phase: 'processing', resultUrl: null }, { track: 1 }),
      liveLayer('failed', { phase: 'failed', resultUrl: null }, { track: 2 }),
      sample('sample', { track: 3 }),
    ]
    expect(shown(layers, 3)).toBe('done')
    expect(shown(layers.slice(1), 3)).toBeNull()
  })

  it('only overlaps where both edits are', () => {
    const layers = [real('a', { start: 2, end: 7 }), real('b', { track: 1, start: 5, end: 9, fullStart: 5, fullEnd: 9 })]
    expect(shown(layers, 4)).toBe('a')
    expect(shown(layers, 6)).toBe('b')
    expect(shown(layers, 8)).toBe('b')
  })
})

describe('resultTime', () => {
  it('counts from the first second that was paid for', () => {
    const layer = { fullStart: 2, fullEnd: 7 }
    expect(resultTime(layer, 2)).toBe(0)
    expect(resultTime(layer, 4.5)).toBe(2.5)
    expect(resultTime(layer, 7)).toBe(5)
  })

  it('is not shifted by trimming', () => {
    const trimmed = real('a', { start: 4, end: 6, fullStart: 2, fullEnd: 7 })
    expect(resultTime(trimmed, 4)).toBe(2)
    expect(resultTime(trimmed, 5.25)).toBe(3.25)
  })

  it('stays inside the video for a playhead outside the edit', () => {
    const layer = { fullStart: 2, fullEnd: 7 }
    expect(resultTime(layer, 0)).toBe(0)
    expect(resultTime(layer, 30)).toBe(5)
  })
})

describe('resultsNear', () => {
  const ids = (layers: EditLayer[], time: number) => resultsNear(layers, time).map((layer) => layer.id)

  it('has a player ready a little before the playhead arrives, and for a moment after it leaves', () => {
    const layers = [real('a', { start: 10, end: 15, fullStart: 10, fullEnd: 15 })]
    expect(ids(layers, 10 - PRELOAD_LEAD_SECONDS - 0.01)).toEqual([])
    expect(ids(layers, 10 - PRELOAD_LEAD_SECONDS)).toEqual(['a'])
    expect(ids(layers, 12)).toEqual(['a'])
    expect(ids(layers, 15 + LINGER_SECONDS - 0.01)).toEqual(['a'])
    expect(ids(layers, 15 + LINGER_SECONDS)).toEqual([])
  })

  it('is not one player for every edit in the project', () => {
    const layers = Array.from({ length: 12 }, (_, index) =>
      real(`e${index}`, { start: index * 10, end: index * 10 + 5, fullStart: index * 10, fullEnd: index * 10 + 5 }),
    )
    expect(ids(layers, 52)).toEqual(['e5'])
    expect(ids(layers, 58)).toEqual(['e6'])
  })

  it('leaves out hidden edits and edits with no video', () => {
    const layers = [real('hidden', { enabled: false }), liveLayer('making', { phase: 'queued' }), sample('sample')]
    expect(ids(layers, 3)).toEqual([])
  })

  it('keeps what is on show when there are more near than the cap allows', () => {
    const stack = Array.from({ length: MAX_RESULT_VIDEOS + 2 }, (_, track) => real(`t${track}`, { track }))
    const near = ids(stack, 3)
    expect(near).toHaveLength(MAX_RESULT_VIDEOS)
    expect(near[0]).toBe(resultLayerAt(stack, 3)?.id)

    // Under the playhead comes before merely close to it.
    const crowd = [
      real('soon1', { start: 4, end: 6, fullStart: 4, fullEnd: 6, track: 1 }),
      real('soon2', { start: 5, end: 6, fullStart: 5, fullEnd: 6, track: 2 }),
      real('soon3', { start: 5.5, end: 6, fullStart: 5.5, fullEnd: 6, track: 3 }),
      real('here', { start: 2, end: 4, fullStart: 2, fullEnd: 4 }),
    ]
    expect(ids(crowd, 3)).toEqual(['here', 'soon1', 'soon2'])
  })

  it('reads back from its string, which does not change while the same players are needed', () => {
    const layers = [real('a'), real('b', { track: 1 })]
    expect(parseNear(nearKey(layers, 3))).toEqual([
      { id: 'a', url: 'blob:a' },
      { id: 'b', url: 'blob:b' },
    ])
    expect(nearKey(layers, 3)).toBe(nearKey(layers, 6.5))
    expect(nearKey([...layers].reverse(), 3)).toBe(nearKey(layers, 3))
    expect(nearKey(layers, 30)).toBe('')
    expect(parseNear('')).toEqual([])
  })
})

describe('resultStep', () => {
  // Seconds 2 to 7 of the clip; its video runs 0 to 5.
  const layer = { start: 2, end: 7, fullStart: 2, fullEnd: 7 }
  const player = (patch: Partial<ResultPlayer> = {}): ResultPlayer => ({
    paused: false,
    ended: false,
    seeking: false,
    time: 0,
    rate: 1,
    asked: null,
    ...patch,
  })
  const playing = (playhead: number) => ({ playing: true, playhead })
  const paused = (playhead: number) => ({ playing: false, playhead })

  it('plays along in step and leaves a result that is close enough alone', () => {
    const step = resultStep(layer, playing(4), player({ time: 2 + PLAY_DRIFT_SECONDS / 2 }))
    expect(step).toEqual({ running: true, seekTo: null, rate: 1, play: false, pause: false })
  })

  it('starts a result that was waiting when the playhead reaches it', () => {
    const step = resultStep(layer, playing(2.01), player({ paused: true, time: 0 }))
    expect(step.play).toBe(true)
    expect(step.seekTo).toBeNull()
  })

  it('does not start over a result that ran to its own end a frame early', () => {
    const ended = player({ paused: true, ended: true, time: 4.96 })
    expect(resultStep(layer, playing(6.98), ended)).toMatchObject({ running: true, play: false, seekTo: null })
    // A jump back from there is a seek; once it lands the video is no longer ended and plays.
    expect(resultStep(layer, playing(3), ended)).toMatchObject({ seekTo: 1, play: false })
    expect(resultStep(layer, playing(3), player({ paused: true, time: 1 })).play).toBe(true)
  })

  it('closes a gap past 80 ms by playing a little fast or slow, not by seeking', () => {
    expect(PLAY_DRIFT_SECONDS).toBe(0.08)
    const behind = resultStep(layer, playing(4), player({ time: 2 - 0.1 }))
    expect(behind).toMatchObject({ seekTo: null, rate: CATCH_UP_RATE })
    const ahead = resultStep(layer, playing(4), player({ time: 2 + 0.1 }))
    expect(ahead).toMatchObject({ seekTo: null, rate: FALL_BACK_RATE })
    // Just inside the limit is not drift.
    expect(resultStep(layer, playing(4), player({ time: 2 - 0.07 })).rate).toBe(1)
  })

  it('keeps closing the gap until it is gone, then plays at the main video\'s speed again', () => {
    const still = resultStep(layer, playing(4), player({ time: 2 - 0.05, rate: CATCH_UP_RATE }))
    expect(still.rate).toBe(CATCH_UP_RATE)
    const done = resultStep(layer, playing(4), player({ time: 2 - SETTLED_SECONDS / 2, rate: CATCH_UP_RATE }))
    expect(done.rate).toBe(1)
    // Overshot while slowing down: turn round.
    expect(resultStep(layer, playing(4), player({ time: 2 - 0.05, rate: FALL_BACK_RATE })).rate).toBe(CATCH_UP_RATE)
  })

  it('seeks when the playhead jumped, once, and lets that seek land', () => {
    const jumped = resultStep(layer, playing(6), player({ time: 1 }))
    expect(jumped).toMatchObject({ running: true, seekTo: 4, rate: 1 })
    expect(4 - 1).toBeGreaterThan(SEEK_NOT_CHASE_SECONDS)
    expect(resultStep(layer, playing(6), player({ time: 1, seeking: true })).seekTo).toBeNull()
  })

  it('holds a paused result on the playhead\'s frame while scrubbing', () => {
    const step = resultStep(layer, paused(4.5), player({ paused: true, time: 1 }))
    expect(step).toEqual({ running: false, seekTo: 2.5, rate: 1, play: false, pause: false })
    // Close enough already.
    expect(resultStep(layer, paused(4.5), player({ paused: true, time: 2.49 })).seekTo).toBeNull()
  })

  it('does not ask twice for a moment the browser landed a frame away from', () => {
    const landedOff = player({ paused: true, time: 2.45, asked: 2.5 })
    expect(resultStep(layer, paused(4.5), landedOff).seekTo).toBeNull()
    // A new moment is a new seek.
    expect(resultStep(layer, paused(4.6), landedOff).seekTo).toBeCloseTo(2.6)
  })

  it('waits for a seek under way before starting another, so fast scrubbing still shows frames', () => {
    expect(resultStep(layer, paused(4.5), player({ paused: true, seeking: true, time: 1 })).seekTo).toBeNull()
  })

  it('pauses with the main video, and drops any catching-up speed', () => {
    const step = resultStep(layer, paused(4), player({ time: 2, rate: CATCH_UP_RATE }))
    expect(step).toMatchObject({ running: false, pause: true, play: false, rate: 1 })
  })

  it('waits, paused, on the frame it will come in on before the playhead reaches it', () => {
    const step = resultStep(layer, playing(0.5), player({ paused: true, time: 3 }))
    expect(step).toMatchObject({ running: false, seekTo: 0, play: false })
    const trimmed = { start: 4, end: 6, fullStart: 2, fullEnd: 7 }
    expect(resultStep(trimmed, playing(3.5), player({ paused: true, time: 0 })).seekTo).toBe(2)
  })

  it('stops at its last frame once the playhead has passed it', () => {
    const step = resultStep(layer, playing(7.2), player({ time: 5 }))
    expect(step.running).toBe(false)
    expect(step.pause).toBe(true)
    expect(step.seekTo).toBeCloseTo(4.96)
  })
})

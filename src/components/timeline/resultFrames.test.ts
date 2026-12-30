import { beforeEach, describe, expect, it, vi } from 'vitest'
import { liveLayer } from '../../live/testLayer'
import type { EditLayer } from '../../studio/types'
import { clearResultFrames, requestResultFrames, resultAspect, resultFrames, resultSize, resultSource, setResultFrames } from './resultFrames'

const picture = { width: 1280, height: 720 }

/** A stand-in for the frame reader: hands back `made` frames and says `total` were due. */
function reader(made: number, total = made) {
  return vi.fn(async (_clip: unknown, onFrame?: (frames: readonly string[], total: number) => void) => {
    const out = Array.from({ length: made }, (_, index) => `frame-${index}`)
    onFrame?.(out, total)
    return out
  })
}

/** The same layer as a sample edit: nothing real behind it. */
function sampleLayer(): EditLayer {
  const layer = liveLayer('a')
  delete layer.live
  return layer
}

beforeEach(() => clearResultFrames())

describe('resultSource', () => {
  it('is the finished video of a delivered edit, as long as the seconds it was made for', () => {
    const layer = liveLayer('a', { resultUrl: 'blob:a' }, { start: 3, end: 5, fullStart: 2, fullEnd: 7 })
    expect(resultSource(layer)).toEqual({ resultId: 'a', url: 'blob:a', seconds: 5 })
  })

  it('is nothing for a sample, an edit under way, or a video that is not loaded', () => {
    const sample = sampleLayer()
    expect(resultSource(sample)).toBeNull()
    expect(resultSource(liveLayer('a', { phase: 'processing', resultUrl: 'blob:a' }))).toBeNull()
    expect(resultSource(liveLayer('a', { resultUrl: null }))).toBeNull()
    expect(resultSource(liveLayer('a', { resultId: null, resultUrl: 'blob:a' }))).toBeNull()
  })
})

describe('the shape of a result', () => {
  it('is the finished video’s recorded size, not the footage’s', () => {
    const layer = liveLayer('a', { resultWidth: 832, resultHeight: 480 })
    expect(resultSize(layer)).toEqual({ width: 832, height: 480 })
    expect(resultAspect(layer, 16 / 9)).toBeCloseTo(832 / 480)
    expect(resultAspect(liveLayer('b', { resultWidth: 720, resultHeight: 1280 }), 16 / 9)).toBeCloseTo(9 / 16)
  })

  it('falls back to the footage when no size is on record', () => {
    expect(resultSize(liveLayer('a'))).toBeNull()
    expect(resultAspect(liveLayer('a'), 16 / 9)).toBe(16 / 9)
    expect(resultAspect(sampleLayer(), 4 / 3)).toBe(4 / 3)
    expect(resultAspect(liveLayer('a', { resultWidth: 832, resultHeight: 0 }), 16 / 9)).toBe(16 / 9)
  })
})

describe('reading a result’s frames', () => {
  const source = { resultId: 'a', url: 'blob:a', seconds: 5 }

  it('has none until they are read, then keeps them', async () => {
    expect(resultFrames('a')).toEqual([])
    const read = reader(4)
    expect(requestResultFrames(source, picture, read)).toBe(true)
    await vi.waitFor(() => expect(resultFrames('a')).toHaveLength(4))
    expect(read).toHaveBeenCalledWith({ url: 'blob:a', duration: 5, ...picture }, expect.any(Function))
  })

  it('reads each result once, however many strips ask', async () => {
    const read = reader(4)
    expect(requestResultFrames(source, picture, read)).toBe(true)
    expect(requestResultFrames(source, picture, read)).toBe(false)
    await vi.waitFor(() => expect(resultFrames('a')).toHaveLength(4))
    expect(requestResultFrames(source, picture, read)).toBe(false)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('keeps nothing when the reader stops part way, and does not ask the same video again', async () => {
    const read = reader(2, 4)
    requestResultFrames(source, picture, read)
    await vi.waitFor(() => expect(read).toHaveBeenCalled())
    await Promise.resolve()
    expect(resultFrames('a')).toEqual([])
    expect(requestResultFrames(source, picture, read)).toBe(false)
    // The same result under a new address, as after the page made its link again, gets one more try.
    expect(requestResultFrames({ ...source, url: 'blob:b' }, picture, reader(4))).toBe(true)
    await vi.waitFor(() => expect(resultFrames('a')).toHaveLength(4))
  })

  it('carries on after a reader that throws', async () => {
    requestResultFrames(source, picture, vi.fn().mockRejectedValue(new Error('gone')))
    requestResultFrames({ resultId: 'b', url: 'blob:b', seconds: 2 }, picture, reader(3))
    await vi.waitFor(() => expect(resultFrames('b')).toHaveLength(3))
    expect(resultFrames('a')).toEqual([])
  })

  it('hands back the same list every time, and one shared empty list', () => {
    expect(resultFrames('a')).toBe(resultFrames(null))
    setResultFrames('a', ['x'])
    expect(resultFrames('a')).toBe(resultFrames('a'))
  })
})

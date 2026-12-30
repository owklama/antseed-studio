import { describe, expect, it } from 'vitest'
import { addCut, assignTrack, layersAt, segmentAt, segments, snapRange, trackCount, snapWholeRange } from './timeline'
import type { EditLayer } from './types'

function layer(partial: Partial<EditLayer>): EditLayer {
  const merged: EditLayer = {
    id: 'l',
    kind: 'prompt',
    start: 0,
    end: 1,
    track: 0,
    prompt: '',
    preset: null,
    references: [],
    settings: [],
    mask: [],
    modelId: 'm',
    modelName: 'M',
    sellerName: 'S',
    resolution: '720p',
    priceUsd: 0,
    status: 'ready',
    progress: 1,
    enabled: true,
    createdAt: 0,
    fullStart: 0,
    fullEnd: 0,
    ...partial,
  }
  // Unless a test says otherwise, an edit is untrimmed: it shows all the seconds it was rendered for.
  return { ...merged, fullStart: partial.fullStart ?? merged.start, fullEnd: partial.fullEnd ?? merged.end }
}

describe('snapRange', () => {
  it('rounds the length to whole seconds', () => {
    expect(snapRange(2, 6.4, 15)).toEqual({ start: 2, end: 6 })
    expect(snapRange(2, 6.6, 15)).toEqual({ start: 2, end: 7 })
  })

  it('orders the ends when dragged right to left', () => {
    expect(snapRange(9, 4, 15)).toEqual({ start: 4, end: 9 })
  })

  it('never returns less than one second', () => {
    expect(snapRange(3, 3.05, 15)).toEqual({ start: 3, end: 4 })
  })

  it('keeps the range inside the clip by moving its start back', () => {
    expect(snapRange(13, 20, 15)).toEqual({ start: 13, end: 15 })
    expect(snapRange(14.6, 14.9, 15)).toEqual({ start: 14, end: 15 })
  })

  it('caps the length at the whole seconds the clip has', () => {
    expect(snapRange(0, 99, 7.5)).toEqual({ start: 0, end: 7 })
  })

  it('returns null for a clip shorter than the shortest edit', () => {
    expect(snapRange(0, 0.5, 0.8)).toBeNull()
  })
})

describe('assignTrack', () => {
  it('uses the lowest row when nothing overlaps', () => {
    expect(assignTrack([layer({ start: 0, end: 3 })], { start: 3, end: 5 })).toBe(0)
  })

  it('stacks onto the next row when the range is covered', () => {
    const layers = [layer({ start: 0, end: 5, track: 0 }), layer({ start: 2, end: 6, track: 1 })]
    expect(assignTrack(layers, { start: 4, end: 7 })).toBe(2)
  })

  it('fills a gap in a lower row', () => {
    const layers = [layer({ start: 0, end: 2, track: 0 }), layer({ start: 0, end: 9, track: 1 })]
    expect(assignTrack(layers, { start: 5, end: 8 })).toBe(0)
  })
})

describe('trackCount', () => {
  it('is one for an empty timeline', () => {
    expect(trackCount([])).toBe(1)
  })

  it('counts up to the highest row in use', () => {
    expect(trackCount([layer({ track: 0 }), layer({ track: 2 })])).toBe(3)
  })
})

describe('cuts', () => {
  it('adds cuts in order', () => {
    expect(addCut([5], 2, 10)).toEqual([2, 5])
  })

  it('ignores a cut at either end or on top of another', () => {
    expect(addCut([5], 0.02, 10)).toEqual([5])
    expect(addCut([5], 9.98, 10)).toEqual([5])
    expect(addCut([5], 5.04, 10)).toEqual([5])
  })

  it('splits the base track into segments', () => {
    expect(segments([2, 5], 10)).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 5 },
      { start: 5, end: 10 },
    ])
    expect(segments([], 10)).toEqual([{ start: 0, end: 10 }])
  })

  it('finds the segment under a time, including the very end', () => {
    expect(segmentAt([2, 5], 10, 3)).toEqual({ start: 2, end: 5 })
    expect(segmentAt([2, 5], 10, 10)).toEqual({ start: 5, end: 10 })
  })
})

describe('layersAt', () => {
  it('returns finished, visible layers under the time, lowest row first', () => {
    const layers = [
      layer({ id: 'top', start: 0, end: 5, track: 1 }),
      layer({ id: 'bottom', start: 0, end: 5, track: 0 }),
      layer({ id: 'hidden', start: 0, end: 5, track: 2, enabled: false }),
      layer({ id: 'rendering', start: 0, end: 5, track: 3, status: 'rendering' }),
      layer({ id: 'elsewhere', start: 6, end: 8, track: 0 }),
    ]
    expect(layersAt(layers, 2).map((l) => l.id)).toEqual(['bottom', 'top'])
  })

  it('treats the end of a layer as outside it', () => {
    expect(layersAt([layer({ start: 0, end: 5 })], 5)).toEqual([])
  })
})

describe('snapWholeRange', () => {
  it('puts each end on its nearest whole second', () => {
    expect(snapWholeRange(2.4, 7.3, 27.58)).toEqual({ start: 2, end: 7 })
    expect(snapWholeRange(2.6, 7.7, 27.58)).toEqual({ start: 3, end: 8 })
    expect(snapWholeRange(7.3, 2.4, 27.58)).toEqual({ start: 2, end: 7 })
    expect(snapWholeRange(3.6, 9.1, 27.58)).toEqual({ start: 4, end: 9 })
  })

  it('never returns a fraction, whatever is dragged', () => {
    for (const [a, b] of [[0.01, 0.2], [3.499, 9.501], [26.9, 27.58], [0, 27.58], [13.37, 13.38]]) {
      const range = snapWholeRange(a, b, 27.58)!
      expect(Number.isInteger(range.start)).toBe(true)
      expect(Number.isInteger(range.end)).toBe(true)
      expect(range.end - range.start).toBeGreaterThanOrEqual(1)
      expect(range.start).toBeGreaterThanOrEqual(0)
      expect(range.end).toBeLessThanOrEqual(27)
    }
  })

  it('stays inside the last whole second of the clip', () => {
    expect(snapWholeRange(25.2, 30, 27.58)).toEqual({ start: 25, end: 27 })
    expect(snapWholeRange(27.2, 27.5, 27.58)).toEqual({ start: 26, end: 27 })
    expect(snapWholeRange(0, 100, 27.58)).toEqual({ start: 0, end: 27 })
  })

  it('makes a click one second long', () => {
    expect(snapWholeRange(4.2, 4.2, 10)).toEqual({ start: 4, end: 5 })
  })

  it('has no range for a clip under a second', () => {
    expect(snapWholeRange(0, 0.5, 0.9)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import type { EditLayer } from '../studio/types'
import { sourceSpans } from './stack.ts'
import { liveLayer } from './testLayer.ts'

/** A delivered real edit over seconds 2 to 7, its video in Assets under its own id. */
const real = (id: string, layer: Partial<EditLayer> = {}) => liveLayer(id, {}, layer)

describe('what an edit over earlier edits is made from', () => {
  it('is all original when nothing delivered lies under the selection', () => {
    expect(sourceSpans([], { start: 2, end: 7 })).toEqual([])
    expect(sourceSpans([real('a')], { start: 8, end: 12 })).toEqual([])
    // An edit that ends where the selection starts does not touch it.
    expect(sourceSpans([real('a')], { start: 7, end: 9 })).toEqual([])
  })

  it('takes the seconds an earlier edit covers from its video, counted from the first second it was paid for', () => {
    expect(sourceSpans([real('a')], { start: 2, end: 7 })).toEqual([{ layerId: 'a', assetId: 'a', from: 2, to: 7, at: 0 }])
    expect(sourceSpans([real('a')], { start: 4, end: 10 })).toEqual([{ layerId: 'a', assetId: 'a', from: 4, to: 7, at: 2 }])
    // Trimmed to 3 to 6: only those seconds show, and its video still starts at second 2.
    expect(sourceSpans([real('a', { start: 3, end: 6 })], { start: 0, end: 10 })).toEqual([{ layerId: 'a', assetId: 'a', from: 3, to: 6, at: 1 }])
  })

  it('leaves out an edit that is hidden, not delivered, a sample, or whose file is gone', () => {
    const sample = real('sample')
    delete sample.live
    const layers = [real('hidden', { enabled: false }), liveLayer('running', { phase: 'processing', resultId: null }), liveLayer('gone', { missing: true }), sample]
    expect(sourceSpans(layers, { start: 2, end: 7 })).toEqual([])
  })

  it('takes each stretch from the topmost edit there, as the viewer shows it', () => {
    const under = real('under', { start: 0, end: 6, fullStart: 0, fullEnd: 6, track: 0 })
    const over = real('over', { start: 4, end: 9, fullStart: 4, fullEnd: 9, track: 1 })
    expect(sourceSpans([under, over], { start: 2, end: 10 })).toEqual([
      { layerId: 'under', assetId: 'under', from: 2, to: 4, at: 2 },
      { layerId: 'over', assetId: 'over', from: 4, to: 9, at: 0 },
    ])
    // On one row, the newer one.
    const newer = real('newer', { createdAt: 2_000 })
    expect(sourceSpans([newer, real('older')], { start: 2, end: 7 }).map((span) => span.layerId)).toEqual(['newer'])
  })

  it('picks up the lower edit again where the upper one ends', () => {
    const under = real('under', { start: 0, end: 10, fullStart: 0, fullEnd: 10, track: 0 })
    const over = real('over', { start: 3, end: 5, fullStart: 3, fullEnd: 5, track: 1 })
    expect(sourceSpans([under, over], { start: 1, end: 8 })).toEqual([
      { layerId: 'under', assetId: 'under', from: 1, to: 3, at: 1 },
      { layerId: 'over', assetId: 'over', from: 3, to: 5, at: 0 },
      { layerId: 'under', assetId: 'under', from: 5, to: 8, at: 5 },
    ])
  })
})

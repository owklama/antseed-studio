import { describe, expect, it } from 'vitest'
import { KIND_LOOK } from '../../studio/kinds'
import type { EditLayer } from '../../studio/types'
import { liveLayer } from '../../live/testLayer'
import { activeKindsAt, lookFilterAt, parseKinds, parseWorking, sampleLookAt, workingAt, workingLinesAt } from './look'

function layer(partial: Partial<EditLayer>): EditLayer {
  const merged: EditLayer = {
    id: 'edit_test',
    kind: 'relight',
    start: 2,
    end: 6,
    track: 0,
    prompt: '',
    preset: null,
    references: [],
    settings: [],
    mask: [],
    modelId: 'fal-ai/wan/v2.7/edit-video',
    modelName: 'Wan 2.7 Edit',
    sellerName: 'Demo Seller One',
    resolution: '720p',
    priceUsd: 0.4,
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

describe('lookFilterAt', () => {
  it('is empty where no edit covers the moment', () => {
    expect(lookFilterAt([layer({})], 1)).toBe('')
    // The end of a strip is exclusive.
    expect(lookFilterAt([layer({})], 6)).toBe('')
  })

  it('joins the filters of the edits at the moment, lowest row first', () => {
    const layers = [layer({ id: 'b', kind: 'camera', track: 1 }), layer({ id: 'a', kind: 'relight', track: 0 })]
    expect(lookFilterAt(layers, 3)).toBe(
      `${KIND_LOOK.relight.placeholderFilter} ${KIND_LOOK.camera.placeholderFilter}`,
    )
  })

  it('leaves out hidden, rendering and failed edits', () => {
    const layers = [
      layer({ id: 'a', enabled: false }),
      layer({ id: 'b', status: 'rendering', progress: 0.4 }),
      layer({ id: 'c', status: 'failed' }),
    ]
    expect(lookFilterAt(layers, 3)).toBe('')
  })

  it('never gives a real edit a stand-in look, in any phase', () => {
    for (const phase of ['preparing', 'processing', 'downloading', 'delivered', 'failed', 'kept', 'price-check', 'no-answer'] as const) {
      expect(lookFilterAt([liveLayer('a', { phase, resultUrl: phase === 'delivered' ? 'blob:a' : null })], 3), phase).toBe('')
    }
  })

  it('keeps the look of a sample edit that shares the moment with a real one', () => {
    const layers = [liveLayer('real', { resultUrl: 'blob:real' }), layer({ id: 'sample', kind: 'camera', track: 1 })]
    expect(lookFilterAt(layers, 3)).toBe(KIND_LOOK.camera.placeholderFilter)
    expect(sampleLookAt(layers, 3)).toBe(true)
  })
})

describe('sampleLookAt', () => {
  it('is true only where a finished, visible sample edit covers the moment', () => {
    expect(sampleLookAt([layer({})], 3)).toBe(true)
    expect(sampleLookAt([layer({})], 7)).toBe(false)
    expect(sampleLookAt([layer({ enabled: false })], 3)).toBe(false)
    expect(sampleLookAt([liveLayer('a', { resultUrl: 'blob:a' })], 3)).toBe(false)
  })
})

describe('activeKindsAt', () => {
  it('lists one kind per edit, so two edits of a kind give two chips', () => {
    const layers = [layer({ id: 'a', track: 0 }), layer({ id: 'b', track: 1 }), layer({ id: 'c', kind: 'location', track: 2 })]
    expect(parseKinds(activeKindsAt(layers, 3))).toEqual(['relight', 'relight', 'location'])
  })

  it('reads back as no kinds when nothing is shown', () => {
    expect(activeKindsAt([layer({})], 0)).toBe('')
    expect(parseKinds('')).toEqual([])
  })

  it('counts a real edit only once its video is here to be shown', () => {
    expect(activeKindsAt([liveLayer('a', { resultUrl: 'blob:a' }, { kind: 'relight' })], 3)).toBe('relight')
    expect(activeKindsAt([liveLayer('a', { resultUrl: null })], 3)).toBe('')
    expect(activeKindsAt([liveLayer('a', { phase: 'processing' })], 3)).toBe('')
    expect(activeKindsAt([liveLayer('a', { resultUrl: 'blob:a' }, { enabled: false })], 3)).toBe('')
  })
})

describe('workingAt', () => {
  it('names a sample edit and how far its render is', () => {
    expect(workingAt([layer({ status: 'rendering', progress: 0.42 })], 3)).toEqual([{ tool: 'Relight', status: 'Rendering 42%', busy: true }])
  })

  it('gives one line per edit being made over the moment, lowest row first', () => {
    const layers = [
      layer({ id: 'a', kind: 'camera', track: 1, status: 'rendering', progress: 0.1 }),
      layer({ id: 'b', kind: 'relight', track: 0, status: 'rendering', progress: 0.5 }),
    ]
    expect(workingAt(layers, 3).map((line) => `${line.tool}: ${line.status}`)).toEqual(['Relight: Rendering 50%', 'Move camera: Rendering 10%'])
  })

  it('is empty for finished, hidden or out-of-range edits', () => {
    expect(workingAt([layer({})], 3)).toEqual([])
    expect(workingAt([layer({ status: 'rendering', enabled: false })], 3)).toEqual([])
    expect(workingAt([layer({ status: 'rendering' })], 7)).toEqual([])
  })

  it('names the phase of a real edit, with no percentage, for every phase it can be in while being made', () => {
    const line = (phase: Parameters<typeof liveLayer>[1] & {}) => workingAt([liveLayer('a', phase, { kind: 'location', progress: 0.42 })], 3)
    const expected = [
      ['preparing', 'Preparing', true],
      ['uploading', 'Sending', true],
      ['queued', 'Queued', true],
      ['processing', 'Making the video', true],
      ['downloading', 'Downloading', true],
      // These wait on the user: said, but without a spinner.
      ['kept', 'Paused', false],
      ['price-check', 'Price changed', false],
      ['no-answer', 'No answer', false],
    ] as const
    for (const [phase, status, busy] of expected) {
      expect(line({ phase }), phase).toEqual([{ tool: 'Change location', status, busy }])
      expect(status).not.toMatch(/%|\d/)
    }
  })

  it('has no line for a real edit that failed, or one that is delivered', () => {
    expect(workingAt([liveLayer('a', { phase: 'failed', failure: { reason: 'Refused', charged: 'no' } })], 3)).toEqual([])
    expect(workingAt([liveLayer('a', { resultUrl: 'blob:a' })], 3)).toEqual([])
  })

  it('covers the trimmed seconds only, and not a hidden edit', () => {
    const making = liveLayer('a', { phase: 'processing' }, { start: 4, end: 6, fullStart: 2, fullEnd: 7 })
    expect(workingAt([making], 3)).toEqual([])
    expect(workingAt([making], 4)).toHaveLength(1)
    expect(workingAt([{ ...making, enabled: false }], 4)).toEqual([])
  })
})

describe('workingLinesAt', () => {
  it('reads back as the same lines', () => {
    const layers = [
      liveLayer('a', { phase: 'processing' }, { track: 0 }),
      liveLayer('b', { phase: 'price-check' }, { track: 1, kind: 'relight' }),
    ]
    expect(parseWorking(workingLinesAt(layers, 3))).toEqual(workingAt(layers, 3))
  })

  it('is one unchanging string while nothing about the edits changes, and empty when none is being made', () => {
    const layers = [liveLayer('a', { phase: 'processing' })]
    expect(workingLinesAt(layers, 3)).toBe(workingLinesAt(layers, 5))
    expect(workingLinesAt(layers, 9)).toBe('')
    expect(parseWorking('')).toEqual([])
  })
})

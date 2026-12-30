import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveLayer } from '../live/testLayer.ts'
import { LIVE_PHASE_PROGRESS, useStudio, type LiveEditFacts } from './store'
import { isLiveEdit, type Clip, type EditRequest } from './types'

const CLIP: Clip = { id: 'clip_test', name: 'test.mp4', url: 'blob:test', duration: 27.58, width: 1280, height: 720, thumbnails: [] }
const REQUEST: EditRequest = { kind: 'relight', range: { start: 2, end: 7 }, prompt: 'warmer', preset: 'golden-hour', references: [], settings: [], mask: [], modelId: 'seller:venice-video:example', resolution: '480p' }
const FACTS: LiveEditFacts = { modelId: 'seller:venice-video:example', modelName: 'Example Edit', sellerName: 'Example Seller A', priceUsdc: 159_250n, prompt: 'Relight the scene. warmer', source: 'v1:source' }

const studio = () => useStudio.getState()
const only = () => studio().layers[0]

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().closeClip()
  useStudio.setState({ wallet: { connected: false, address: null, balanceUsd: 0 }, wholeSeconds: false })
  studio().loadClip(CLIP)
})

afterEach(() => {
  studio().closeClip()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('placing a real edit', () => {
  it('lays a strip in its first phase, with the exact price and the prompt that is sent', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    expect(only()).toMatchObject({
      id,
      kind: 'relight',
      start: 2,
      end: 7,
      prompt: 'Relight the scene. warmer',
      modelName: 'Example Edit',
      sellerName: 'Example Seller A',
      priceUsd: 0.15925,
      status: 'rendering',
      progress: LIVE_PHASE_PROGRESS.preparing,
      live: { priceUsdc: '159250', phase: 'preparing', resultId: null, resultUrl: null, bytes: 0, failure: null, source: 'v1:source' },
    })
    expect(isLiveEdit(only())).toBe(true)
  })

  it('is one undo step named after the tool, and closes the composer', () => {
    studio().openTool('relight')
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    expect(studio().past.at(-1)?.label).toBe('Relight')
    expect(studio()).toMatchObject({ activeTool: null, range: null, selectedLayerId: id })
  })

  it('takes no pretend money: the demo wallet and its total are untouched', () => {
    studio().connectWallet()
    const before = { balance: studio().wallet.balanceUsd, spent: studio().spentUsd }
    studio().placeLiveEdit(REQUEST, FACTS)
    expect({ balance: studio().wallet.balanceUsd, spent: studio().spentUsd }).toEqual(before)
  })

  it('is never finished by the pretend render timer, however long it runs', () => {
    studio().placeLiveEdit(REQUEST, FACTS)
    vi.advanceTimersByTime(120_000)
    expect(only()).toMatchObject({ status: 'rendering', progress: LIVE_PHASE_PROGRESS.preparing })
    expect(only().live?.phase).toBe('preparing')
  })

  it('cannot be retried into a pretend render after it failed', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    studio().updateLiveEdit(id, { phase: 'failed', failure: { reason: 'refused', charged: 'no' } })
    studio().retryLayer(id)
    vi.advanceTimersByTime(60_000)
    expect(only()).toMatchObject({ status: 'failed', live: { phase: 'failed', failure: { reason: 'refused', charged: 'no' } } })
  })
})

describe('a real edit moving through its phases', () => {
  it('keeps status, bar and shown price in step with the phase', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    studio().updateLiveEdit(id, { phase: 'processing' })
    expect(only()).toMatchObject({ status: 'rendering', progress: 0.5 })
    studio().updateLiveEdit(id, { phase: 'delivered', resultId: id, resultUrl: 'blob:result', bytes: 3_150_000, priceUsdc: '162500' })
    expect(only()).toMatchObject({ status: 'ready', progress: 1, priceUsd: 0.1625, live: { resultUrl: 'blob:result', bytes: 3_150_000 } })
  })

  it('is not an undo step', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    const steps = studio().past.length
    studio().updateLiveEdit(id, { phase: 'uploading' })
    studio().updateLiveEdit(id, { phase: 'delivered', resultUrl: 'blob:result' })
    expect(studio().past).toHaveLength(steps)
  })

  it('survives undo and redo: a delivered video never turns back into a spinner', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    studio().cutAtPlayhead()
    studio().setPlayhead(10)
    studio().cutAtPlayhead()
    studio().updateLiveEdit(id, { phase: 'delivered', resultId: id, resultUrl: 'blob:result', bytes: 9 })
    studio().undo()
    expect(only()).toMatchObject({ status: 'ready', live: { phase: 'delivered', resultUrl: 'blob:result' } })
    studio().redo()
    expect(only()).toMatchObject({ status: 'ready', live: { phase: 'delivered', resultUrl: 'blob:result' } })
  })

  it('finishes even while its strip is undone, and comes back finished on redo', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    studio().undo()
    expect(studio().layers).toEqual([])
    studio().updateLiveEdit(id, { phase: 'delivered', resultId: id, resultUrl: 'blob:result', bytes: 9 })
    expect(studio().layers).toEqual([])
    studio().redo()
    expect(only()).toMatchObject({ id, status: 'ready', live: { phase: 'delivered', resultUrl: 'blob:result' } })
  })

  it('ignores an id it has never seen', () => {
    studio().updateLiveEdit('edit_unknown', { phase: 'delivered' })
    expect(studio().layers).toEqual([])
  })
})

describe('removing sample edits when the studio goes live', () => {
  beforeEach(() => studio().loadDemo())

  it('removes every sample in one step called "Removed sample edits", and keeps real edits', () => {
    const samples = studio().layers.length
    expect(samples).toBeGreaterThan(0)
    studio().restoreLiveEdits([liveLayer('edit_real', { resultUrl: 'blob:r' }, { track: 5 })])
    const steps = studio().past.length
    expect(studio().removeSampleEdits()).toBe(samples)
    expect(studio().layers.map((l) => l.id)).toEqual(['edit_real'])
    expect(studio().past).toHaveLength(steps + 1)
    expect(studio().past.at(-1)?.label).toBe('Removed sample edits')
  })

  it('comes back with one undo', () => {
    const before = studio().layers.map((l) => l.id)
    studio().removeSampleEdits()
    studio().undo()
    expect(studio().layers.map((l) => l.id)).toEqual(before)
    studio().redo()
    expect(studio().layers).toEqual([])
  })

  it('does nothing, and adds no step, when there are no samples', () => {
    studio().removeSampleEdits()
    const steps = studio().past.length
    expect(studio().removeSampleEdits()).toBe(0)
    expect(studio().past).toHaveLength(steps)
  })

  it('also removes a sample still on its pretend timer, and the timer stops', () => {
    studio().connectWallet()
    studio().addEdit({ ...REQUEST, kind: 'prompt', preset: null, range: { start: 0, end: 2 }, modelId: 'fal-ai/wan/v2.7/edit-video', resolution: '720p' })
    studio().removeSampleEdits()
    vi.advanceTimersByTime(60_000)
    expect(studio().layers).toEqual([])
  })

  it('clears a selection that pointed at a removed sample', () => {
    studio().selectLayer(studio().layers[0].id)
    studio().removeSampleEdits()
    expect(studio().selectedLayerId).toBeNull()
  })
})

describe('putting real edits back on load', () => {
  it('adds them without an undo step, with their video address', () => {
    studio().restoreLiveEdits([liveLayer('edit_a', { resultUrl: 'blob:a' }), liveLayer('edit_b', { resultUrl: 'blob:b' }, { start: 10, end: 14, fullStart: 10, fullEnd: 14 })])
    expect(studio().layers.map((l) => [l.id, l.status, l.live?.resultUrl])).toEqual([
      ['edit_a', 'ready', 'blob:a'],
      ['edit_b', 'ready', 'blob:b'],
    ])
    expect(studio().past).toEqual([])
  })

  it('does not add one that is already there, or a layer that is not real', () => {
    studio().restoreLiveEdits([liveLayer('edit_a')])
    studio().restoreLiveEdits([liveLayer('edit_a'), { ...liveLayer('sample'), live: undefined }])
    expect(studio().layers.map((l) => l.id)).toEqual(['edit_a'])
  })

  it('moves a restored strip up when its saved row is taken at those seconds', () => {
    studio().restoreLiveEdits([liveLayer('edit_a')])
    studio().restoreLiveEdits([liveLayer('edit_b')])
    expect(studio().layers.map((l) => l.track)).toEqual([0, 1])
  })

  it('keeps them through undo and redo of steps made before they were put back', () => {
    studio().setPlayhead(3)
    studio().cutAtPlayhead()
    studio().setPlayhead(6)
    studio().cutAtPlayhead()
    studio().undo()
    studio().restoreLiveEdits([liveLayer('edit_a', { resultUrl: 'blob:a' })])
    studio().undo()
    expect(studio().cuts).toEqual([])
    expect(studio().layers.map((l) => l.id)).toEqual(['edit_a'])
    studio().redo()
    studio().redo()
    expect(studio().cuts).toEqual([3, 6])
    expect(studio().layers.map((l) => [l.id, l.live?.resultUrl])).toEqual([['edit_a', 'blob:a']])
  })

  it('gives a restored strip one row that is free in every step of the history', () => {
    studio().connectWallet()
    studio().addEdit({ ...REQUEST, kind: 'prompt', preset: null, range: { start: 0, end: 2 }, modelId: 'fal-ai/wan/v2.7/edit-video', resolution: '720p' })
    studio().undo()
    studio().restoreLiveEdits([liveLayer('edit_a', {}, { start: 0, end: 2, fullStart: 0, fullEnd: 2, track: 0 })])
    expect(studio().layers.map((l) => [l.id, l.track])).toEqual([['edit_a', 1]])
    studio().redo()
    expect(studio().layers.map((l) => l.track).sort()).toEqual([0, 1])
  })

  it('forgets the last project’s real edits when another video opens', () => {
    const id = studio().placeLiveEdit(REQUEST, FACTS)
    studio().loadClip({ ...CLIP, id: 'clip_other', url: 'blob:other' })
    studio().updateLiveEdit(id, { phase: 'delivered' })
    expect(studio().layers).toEqual([])
  })
})

describe('whole seconds in live mode', () => {
  it('snaps a set range onto whole seconds only while it is on', () => {
    studio().setRange({ start: 2.4, end: 7.3 })
    expect(studio().range).toEqual({ start: 2.4, end: 7.3 })
    studio().setWholeSeconds(true)
    expect(studio().range).toEqual({ start: 2, end: 7 })
    studio().setRange({ start: 3.6, end: 9.1 })
    expect(studio().range).toEqual({ start: 4, end: 9 })
    studio().setWholeSeconds(false)
    studio().setRange({ start: 3.6, end: 9.1 })
    expect(studio().range).toEqual({ start: 3.6, end: 9.1 })
  })

  it('opens a tool on whole seconds at the playhead', () => {
    studio().setWholeSeconds(true)
    studio().setPlayhead(3.4)
    studio().openTool('prompt')
    expect(studio().range).toEqual({ start: 3, end: 8 })
  })

  it('keeps the lane floor and clearing as before', () => {
    studio().setWholeSeconds(true)
    studio().setRange({ start: 1.2, end: 4.9 }, 2)
    expect(studio()).toMatchObject({ range: { start: 1, end: 5 }, rangeFloor: 2 })
    studio().setRange(null)
    expect(studio()).toMatchObject({ range: null, rangeFloor: 0 })
  })
})

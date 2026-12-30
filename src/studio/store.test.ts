import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStudio } from './store'
import type { Clip, EditRequest } from './types'

const CLIP: Clip = {
  id: 'clip_test',
  name: 'test.mp4',
  url: 'blob:test',
  duration: 15,
  width: 1920,
  height: 1080,
  thumbnails: [],
}

function request(partial: Partial<EditRequest> = {}): EditRequest {
  return {
    kind: 'prompt',
    range: { start: 2, end: 7 },
    prompt: ' Make it snow ',
    preset: null,
    references: [],
    settings: [],
    mask: [],
    modelId: 'fal-ai/wan/v2.7/edit-video',
    resolution: '720p',
    ...partial,
  }
}

const studio = () => useStudio.getState()

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().closeClip()
  useStudio.setState({ wallet: { connected: false, address: null, balanceUsd: 0 } })
  studio().loadClip(CLIP)
})

afterEach(() => {
  studio().closeClip()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('adding an edit', () => {
  it('is refused until a wallet is connected', () => {
    expect(studio().addEdit(request())).toEqual({ ok: false, reason: 'not-connected' })
    expect(studio().layers).toEqual([])
  })

  it('charges the quoted price and lays a rendering strip on the timeline', () => {
    studio().connectWallet()
    const before = studio().wallet.balanceUsd
    const result = studio().addEdit(request())
    expect(result.ok).toBe(true)

    const [layer] = studio().layers
    expect(layer).toMatchObject({
      kind: 'prompt',
      start: 2,
      end: 7,
      track: 0,
      prompt: 'Make it snow',
      status: 'rendering',
      priceUsd: 0.5,
      sellerName: 'Demo Seller One',
    })
    expect(studio().wallet.balanceUsd).toBe(before - 0.5)
    expect(studio().spentUsd).toBe(0.5)
    expect(studio().selectedLayerId).toBe(layer.id)
    expect(studio().activeTool).toBeNull()
    expect(studio().range).toBeNull()
  })

  it('finishes rendering after a while', () => {
    studio().connectWallet()
    studio().addEdit(request())
    vi.advanceTimersByTime(60_000)
    expect(studio().layers[0]).toMatchObject({ status: 'ready', progress: 1 })
  })

  it('stacks an overlapping edit on the next row', () => {
    studio().connectWallet()
    studio().addEdit(request())
    studio().addEdit(request({ range: { start: 5, end: 9 } }))
    expect(studio().layers.map((l) => l.track)).toEqual([0, 1])
  })

  it('is refused when the balance does not cover it', () => {
    studio().connectWallet()
    useStudio.setState({ wallet: { ...studio().wallet, balanceUsd: 0.2 } })
    expect(studio().addEdit(request())).toEqual({ ok: false, reason: 'insufficient-funds' })
    expect(studio().wallet.balanceUsd).toBe(0.2)
  })

  it('is refused when the model does not take that length', () => {
    studio().connectWallet()
    expect(studio().addEdit(request({ range: { start: 0, end: 12 } }))).toEqual({ ok: false, reason: 'too-long' })
  })
})

describe('history', () => {
  beforeEach(() => studio().connectWallet())

  it('undoes and redoes an edit without refunding it', () => {
    studio().addEdit(request())
    const paid = studio().wallet.balanceUsd
    studio().undo()
    expect(studio().layers).toEqual([])
    expect(studio().selectedLayerId).toBeNull()
    expect(studio().wallet.balanceUsd).toBe(paid)
    studio().redo()
    expect(studio().layers).toHaveLength(1)
  })

  it('a strip brought back mid-render still finishes', () => {
    studio().addEdit(request())
    vi.advanceTimersByTime(500)
    studio().undo()
    vi.advanceTimersByTime(500)
    studio().redo()
    expect(studio().layers[0].status).toBe('rendering')
    vi.advanceTimersByTime(60_000)
    expect(studio().layers[0].status).toBe('ready')
  })

  it('a new step clears what could be redone', () => {
    studio().setPlayhead(4)
    studio().cutAtPlayhead()
    studio().undo()
    studio().setPlayhead(6)
    studio().cutAtPlayhead()
    expect(studio().future).toEqual([])
    expect(studio().cuts).toEqual([6])
  })

  it('undoTo rolls back to just after the chosen step', () => {
    studio().setPlayhead(4)
    studio().cutAtPlayhead()
    studio().setPlayhead(8)
    studio().cutAtPlayhead()
    studio().addEdit(request())
    const firstCut = studio().past[0]
    studio().undoTo(firstCut.id)
    expect(studio().cuts).toEqual([4])
    expect(studio().layers).toEqual([])
    expect(studio().past.map((e) => e.label)).toEqual(['Cut'])
    expect(studio().future).toHaveLength(2)
  })

  it('labels steps in plain words', () => {
    studio().addEdit(request({ kind: 'relight' }))
    const id = studio().layers[0].id
    studio().toggleLayer(id)
    studio().removeLayer(id)
    expect(studio().past.map((e) => e.label)).toEqual(['Relight', 'Hide edit', 'Remove relight'])
  })
})

describe('cuts, tools and transport', () => {
  it('cuts at the playhead once', () => {
    studio().setPlayhead(4)
    studio().cutAtPlayhead()
    studio().cutAtPlayhead()
    expect(studio().cuts).toEqual([4])
    expect(studio().past).toHaveLength(1)
  })

  it('opening a tool with nothing selected picks seconds from the playhead', () => {
    studio().setPlayhead(3)
    studio().openTool('relight')
    expect(studio().activeTool).toBe('relight')
    expect(studio().range).toEqual({ start: 3, end: 8 })
  })

  it('opening a tool keeps a range that is already selected', () => {
    studio().setRange({ start: 1, end: 3 })
    studio().openTool('upscale')
    expect(studio().range).toEqual({ start: 1, end: 3 })
  })

  it('play at the end starts over', () => {
    studio().setPlayhead(15)
    studio().togglePlay()
    expect(studio()).toMatchObject({ playhead: 0, playing: true })
  })

  it('keeps the playhead inside the clip', () => {
    studio().setPlayhead(99)
    expect(studio().playhead).toBe(15)
    studio().setPlayhead(-3)
    expect(studio().playhead).toBe(0)
  })

  it('loading another clip starts a clean project', () => {
    studio().connectWallet()
    studio().addEdit(request())
    studio().loadClip({ ...CLIP, id: 'clip_other', url: 'blob:other' })
    expect(studio()).toMatchObject({ layers: [], cuts: [], past: [], spentUsd: 0, playhead: 0 })
    expect(studio().wallet.connected).toBe(true)
  })
})

describe('sound, opening and the walkthrough', () => {
  it('setting a volume unmutes, and zero mutes', () => {
    studio().toggleMuted()
    expect(studio().muted).toBe(true)
    studio().setVolume(0.4)
    expect(studio()).toMatchObject({ volume: 0.4, muted: false })
    studio().setVolume(0)
    expect(studio()).toMatchObject({ volume: 0, muted: true })
  })

  it('unmuting from zero volume comes back audible', () => {
    studio().setVolume(0)
    studio().toggleMuted()
    expect(studio()).toMatchObject({ muted: false, volume: 0.5 })
  })

  it('keeps the volume when another video is opened', () => {
    studio().setVolume(0.3)
    studio().loadClip({ ...CLIP, id: 'clip_next', url: 'blob:next' })
    expect(studio().volume).toBe(0.3)
  })

  it('a video that finishes opening clears the opening state and returns to the editor', () => {
    studio().setStageView('how-it-works')
    studio().setOpening({ name: 'next.mp4', duration: 9, poster: null, progress: 0.5 })
    studio().loadClip({ ...CLIP, id: 'clip_next', url: 'blob:next' })
    expect(studio()).toMatchObject({ opening: null, stageView: 'edit' })
  })

  it('the walkthrough pauses playback', () => {
    studio().setPlaying(true)
    studio().setStageView('how-it-works')
    expect(studio().playing).toBe(false)
  })
})

describe('trimming an edit', () => {
  beforeEach(() => {
    studio().connectWallet()
    studio().addEdit(request()) // 2 to 7 on row 0
  })

  const first = () => studio().layers[0]

  it('shows less of the edit and remembers what was rendered', () => {
    studio().trimLayer(first().id, 3, 6)
    expect(first()).toMatchObject({ start: 3, end: 6, fullStart: 2, fullEnd: 7 })
    expect(studio().past.at(-1)?.label).toBe('Trim edit')
  })

  it('cannot grow past what was rendered', () => {
    studio().trimLayer(first().id, 0, 12)
    expect(first()).toMatchObject({ start: 2, end: 7 })
    expect(studio().past).toHaveLength(1)
  })

  it('can grow back after a trim, but not over an edit placed in the freed space', () => {
    studio().trimLayer(first().id, 2, 4)
    studio().addEdit(request({ range: { start: 5, end: 7 } }))
    expect(studio().layers[1].track).toBe(0)
    studio().trimLayer(first().id, 2, 7)
    expect(first()).toMatchObject({ start: 2, end: 4 })
    studio().trimLayer(first().id, 2, 5)
    expect(first()).toMatchObject({ start: 2, end: 5 })
  })

  it('refuses a trim shorter than half a second', () => {
    studio().trimLayer(first().id, 3, 3.2)
    expect(first()).toMatchObject({ start: 2, end: 7 })
  })

  it('takes a trim of exactly half a second wherever its ends fall', () => {
    // 4.1 - 3.6 is 0.49999999999999956 in floating point.
    studio().trimLayer(first().id, 3.6, 4.1)
    expect(first()).toMatchObject({ start: 3.6, end: 4.1 })
  })

  it('does not refund the part trimmed away', () => {
    const paid = studio().wallet.balanceUsd
    studio().trimLayer(first().id, 3, 6)
    expect(studio().wallet.balanceUsd).toBe(paid)
  })
})

describe('the lane a selection lands in', () => {
  beforeEach(() => {
    studio().connectWallet()
    studio().addEdit(request({ range: { start: 2, end: 7 } })) // row 0
    studio().addEdit(request({ range: { start: 2, end: 7 } })) // row 1
  })

  it('stacks a new edit on the edit its plus was pressed over, not in a free lane beneath', () => {
    // Seconds 8 to 12 are free in every row, but the selection was started above row 1.
    studio().setRange({ start: 8, end: 12 }, 2)
    studio().addEdit(request({ range: { start: 8, end: 12 } }))
    expect(studio().layers.at(-1)?.track).toBe(2)
    expect(studio().rangeFloor).toBe(0)
  })

  it('keeps the lane while the selection is resized, and forgets it when cleared', () => {
    studio().setRange({ start: 8, end: 12 }, 2)
    studio().setRange({ start: 8, end: 13 })
    expect(studio().rangeFloor).toBe(2)
    studio().setRange(null)
    studio().setRange({ start: 8, end: 12 })
    expect(studio().rangeFloor).toBe(0)
  })
})

describe('painting a mask', () => {
  beforeEach(() => {
    useStudio.getState().loadDemo()
    useStudio.getState().clearMask()
    useStudio.getState().setBrush({ mode: 'paint', size: 0.08 })
  })

  const stroke = { erase: false, size: 0.08, points: [0.2, 0.2, 0.4, 0.3] }

  it('keeps strokes in the order they were painted and takes the last one back', () => {
    const s = useStudio.getState()
    s.openTool('prompt')
    s.addMaskStroke(stroke)
    s.addMaskStroke({ ...stroke, points: [0.5, 0.5, 0.6, 0.6] })
    expect(useStudio.getState().mask).toHaveLength(2)
    useStudio.getState().undoMaskStroke()
    expect(useStudio.getState().mask).toEqual([stroke])
  })

  it('ignores an empty stroke, and an eraser stroke on a clean picture', () => {
    const s = useStudio.getState()
    s.openTool('prompt')
    s.addMaskStroke({ ...stroke, points: [] })
    s.addMaskStroke({ ...stroke, erase: true })
    expect(useStudio.getState().mask).toEqual([])
  })

  it('clears the paint when the composer opens, closes, or gives way to an edit', () => {
    const s = useStudio.getState()
    s.openTool('prompt')
    s.addMaskStroke(stroke)
    s.closeTool()
    expect(useStudio.getState().mask).toEqual([])

    s.openTool('prompt')
    s.addMaskStroke(stroke)
    s.openTool('relight')
    expect(useStudio.getState().mask).toEqual([])

    s.openTool('prompt')
    s.addMaskStroke(stroke)
    s.selectLayer(useStudio.getState().layers[0].id)
    expect(useStudio.getState().mask).toEqual([])
    expect(useStudio.getState().activeTool).toBeNull()
  })

  it('keeps the brush width inside its limits', () => {
    useStudio.getState().setBrush({ size: 5 })
    expect(useStudio.getState().brush.size).toBe(0.3)
    useStudio.getState().setBrush({ size: 0, mode: 'erase' })
    expect(useStudio.getState().brush).toEqual({ mode: 'erase', size: 0.02 })
  })
})

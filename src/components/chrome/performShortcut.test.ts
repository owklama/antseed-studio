import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE, useStudio } from '../../studio/store'
import type { Clip } from '../../studio/types'
import { performShortcut } from './performShortcut'

const CLIP: Clip = {
  id: 'clip_keys',
  name: 'street.mp4',
  url: 'blob:street',
  duration: 12,
  width: 1920,
  height: 1080,
  thumbnails: [],
}

const studio = () => useStudio.getState()

beforeEach(() => {
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().loadClip(CLIP)
})

afterEach(() => {
  studio().closeClip()
  vi.unstubAllGlobals()
})

describe('performShortcut', () => {
  it('moves the playhead by a step or a second, and to either end', () => {
    studio().setPlayhead(5)
    performShortcut('step-forward')
    expect(studio().playhead).toBe(5.1)
    performShortcut('jump-back')
    expect(studio().playhead).toBe(4.1)
    performShortcut('go-to-end')
    expect(studio().playhead).toBe(12)
    performShortcut('go-to-start')
    expect(studio().playhead).toBe(0)
  })

  it('dismisses one thing per press: the tool, then the selected edit, then the range', () => {
    studio().openTool('relight')
    expect(studio().range).not.toBeNull()

    expect(performShortcut('dismiss')).toBe(true)
    expect(studio().activeTool).toBeNull()
    expect(studio().range).not.toBeNull()

    expect(performShortcut('dismiss')).toBe(true)
    expect(studio().range).toBeNull()

    // Nothing left to dismiss, so Escape keeps its normal meaning.
    expect(performShortcut('dismiss')).toBe(false)
  })

  it('leaves the walkthrough on Escape before anything else', () => {
    studio().openTool('relight')
    studio().setStageView('how-it-works')

    expect(performShortcut('dismiss')).toBe(true)
    expect(studio().stageView).toBe('edit')
    expect(studio().activeTool).toBe('relight')
  })

  it('keeps the editor still while the walkthrough covers it', () => {
    studio().setPlayhead(5)
    studio().setStageView('how-it-works')

    expect(performShortcut('toggle-play')).toBe(false)
    expect(performShortcut('step-forward')).toBe(false)
    expect(performShortcut('cut')).toBe(false)
    expect(studio().playing).toBe(false)
    expect(studio().playhead).toBe(5)
    expect(studio().cuts).toEqual([])
  })

  it('keeps the editor still while the shortcuts page covers it, and leaves the page on Escape', () => {
    studio().setPlayhead(5)
    studio().cutAtPlayhead()
    studio().openTool('prompt')
    studio().addMaskStroke({ erase: false, size: 0.1, points: [0.1, 0.1, 0.5, 0.5] })
    const before = { ...studio() }
    studio().setStageView('shortcuts')

    for (const action of [
      'toggle-play',
      'step-back',
      'step-forward',
      'jump-back',
      'jump-forward',
      'go-to-start',
      'go-to-end',
      'cut',
      'undo',
      'redo',
      'remove-layer',
      'brush-paint',
      'brush-erase',
      'brush-smaller',
      'brush-larger',
    ] as const) {
      expect(performShortcut(action), action).toBe(false)
    }
    expect(studio().playing).toBe(false)
    expect(studio().playhead).toBe(before.playhead)
    expect(studio().cuts).toEqual(before.cuts)
    expect(studio().past).toEqual(before.past)
    expect(studio().mask).toEqual(before.mask)
    expect(studio().brush).toEqual(before.brush)

    // Escape leaves the page and nothing else: the tool that was open stays open.
    expect(performShortcut('dismiss')).toBe(true)
    expect(studio().stageView).toBe('edit')
    expect(studio().activeTool).toBe('prompt')
  })

  it('does not play while another video is being read in', () => {
    studio().setOpening({ name: 'next.mp4', duration: null, poster: null, progress: 0 })
    expect(performShortcut('toggle-play')).toBe(false)
    expect(studio().playing).toBe(false)
  })

  it('leaves the brush keys alone unless the prompt tool is open', () => {
    const before = studio().brush
    for (const action of ['brush-paint', 'brush-erase', 'brush-smaller', 'brush-larger'] as const) {
      expect(performShortcut(action)).toBe(false)
    }
    studio().openTool('relight')
    expect(performShortcut('brush-erase')).toBe(false)
    expect(performShortcut('brush-larger')).toBe(false)
    expect(studio().brush).toEqual(before)
  })

  it('switches between brush and eraser while painting', () => {
    studio().openTool('prompt')
    expect(performShortcut('brush-erase')).toBe(true)
    expect(studio().brush.mode).toBe('erase')
    expect(performShortcut('brush-paint')).toBe(true)
    expect(studio().brush.mode).toBe('paint')
  })

  it('sizes the brush in even steps, within the limits', () => {
    studio().openTool('prompt')
    studio().setBrush({ size: 0.08 })
    performShortcut('brush-larger')
    expect(studio().brush.size).toBe(0.1)
    performShortcut('brush-smaller')
    performShortcut('brush-smaller')
    expect(studio().brush.size).toBe(0.06)
    for (let press = 0; press < 40; press += 1) performShortcut('brush-smaller')
    expect(studio().brush.size).toBe(MIN_BRUSH_SIZE)
    for (let press = 0; press < 40; press += 1) performShortcut('brush-larger')
    expect(studio().brush.size).toBe(MAX_BRUSH_SIZE)
  })

  it('takes back strokes with undo before it reaches the project', () => {
    studio().setPlayhead(5)
    studio().cutAtPlayhead()
    const steps = studio().past.length
    expect(steps).toBeGreaterThan(0)

    studio().openTool('prompt')
    studio().addMaskStroke({ erase: false, size: 0.1, points: [0.1, 0.1, 0.5, 0.5] })
    studio().addMaskStroke({ erase: false, size: 0.1, points: [0.2, 0.8, 0.6, 0.3] })

    expect(performShortcut('undo')).toBe(true)
    expect(studio().mask).toHaveLength(1)
    expect(performShortcut('undo')).toBe(true)
    expect(studio().mask).toHaveLength(0)
    // Nothing of the project was undone while there were strokes to take back.
    expect(studio().past).toHaveLength(steps)

    expect(performShortcut('undo')).toBe(true)
    expect(studio().past).toHaveLength(steps - 1)
  })

  it('removes the selected edit only when there is one', () => {
    expect(performShortcut('remove-layer')).toBe(false)
  })
})

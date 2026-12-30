import { beforeEach, describe, expect, it } from 'vitest'
import { getOffer, quoteSampleEdit } from './catalog'
import { DEMO } from './demo'
import { demoClip, demoHistory, demoLayers } from './demoProject'
import { useStudio } from './store'
import { rangesOverlap } from './timeline'

const studio = () => useStudio.getState()

describe('the demo project', () => {
  it('is the trailer, with a full film strip', () => {
    const clip = demoClip()
    expect(clip).toMatchObject({ name: 'Antseed trailer', url: DEMO.url, duration: DEMO.duration })
    expect(clip.thumbnails).toHaveLength(24)
  })

  it('lays out seven finished edits inside the film, none covering another in its lane', () => {
    const layers = demoLayers()
    expect(layers).toHaveLength(7)
    for (const layer of layers) {
      expect(layer.start).toBeGreaterThanOrEqual(0)
      expect(layer.end).toBeLessThanOrEqual(DEMO.duration)
      expect(layer).toMatchObject({ status: 'ready', enabled: true, fullStart: layer.start, fullEnd: layer.end })
      const clash = layers.find((other) => other !== layer && other.track === layer.track && rangesOverlap(other, layer))
      expect(clash).toBeUndefined()
    }
  })

  it('prices every edit with a model that takes its length', () => {
    for (const layer of demoLayers()) {
      const quoted = quoteSampleEdit(getOffer(layer.modelId), layer.end - layer.start, layer.resolution)
      expect(quoted.ok).toBe(true)
      expect(layer.priceUsd).toBeGreaterThan(0)
    }
  })

  it('has one undo step per edit, each remembering the edits before it', () => {
    const layers = demoLayers()
    const history = demoHistory(layers)
    expect(history).toHaveLength(7)
    expect(history[0].before.layers).toHaveLength(0)
    expect(history[6].before.layers).toHaveLength(6)
  })
})

describe('loading the demo', () => {
  beforeEach(() => studio().closeClip())

  it('opens the trailer with its edits, split view, and nothing charged', () => {
    studio().loadDemo()
    expect(studio()).toMatchObject({ isDemo: true, compare: 'split', spentUsd: 0, opening: null })
    expect(studio().clip?.name).toBe('Antseed trailer')
    expect(studio().layers).toHaveLength(7)
  })

  it('opens past the fade from black, on a moment an edit covers', () => {
    studio().loadDemo()
    const { playhead, layers } = studio()
    expect(playhead).toBeGreaterThanOrEqual(1)
    expect(layers.some((layer) => layer.start <= playhead && playhead < layer.end)).toBe(true)
  })

  it('can be undone edit by edit', () => {
    studio().loadDemo()
    studio().undo()
    expect(studio().layers).toHaveLength(6)
    studio().redo()
    expect(studio().layers).toHaveLength(7)
  })

  it('stops being the demo once another video is opened or it is closed', () => {
    studio().loadDemo()
    studio().loadClip({ ...demoClip(), id: 'clip_own', name: 'mine.mp4', url: 'blob:mine' })
    expect(studio()).toMatchObject({ isDemo: false, compare: 'final' })
    expect(studio().layers).toHaveLength(0)
    studio().loadDemo()
    studio().closeClip()
    expect(studio()).toMatchObject({ isDemo: false, clip: null })
  })
})

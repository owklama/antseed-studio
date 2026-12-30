import { beforeEach, describe, expect, it } from 'vitest'
import { CUTS_KEY, MAX_KEPT_VIDEOS, readKeptCuts, startKeepingCuts, withCuts } from './keptCuts'
import { useStudio } from './store'
import type { Clip } from './types'

const clip = (id: string, sourceAssetId: string | null = null): Clip => ({ id, name: `${id}.mp4`, url: `blob:${id}`, duration: 20, width: 1280, height: 720, thumbnails: [], sourceAssetId })

function storage(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial))
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept }
}

const cutAt = (seconds: number) => {
  useStudio.getState().setPlayhead(seconds)
  useStudio.getState().cutAtPlayhead()
}

let stop = () => {}
beforeEach(() => {
  stop()
  useStudio.getState().closeClip()
})

describe('what is read back', () => {
  it('keeps lists of numbers and drops anything else', () => {
    expect(readKeptCuts(JSON.stringify({ a: [1, 2.5], b: 'no', c: [null, 'x'], d: [3, 'x'] }))).toEqual({ a: [1, 2.5], d: [3] })
    expect(readKeptCuts('not json')).toEqual({})
    expect(readKeptCuts('[1,2]')).toEqual({})
    expect(readKeptCuts(null)).toEqual({})
  })

  it('forgets a video with no cuts left, and the oldest past the limit', () => {
    expect(withCuts({ a: [1], b: [2] }, 'a', [])).toEqual({ b: [2] })
    let kept = {}
    for (let index = 0; index <= MAX_KEPT_VIDEOS; index += 1) kept = withCuts(kept, `video_${index}`, [1])
    expect(Object.keys(kept)).toHaveLength(MAX_KEPT_VIDEOS)
    expect(kept).not.toHaveProperty('video_0')
    expect(kept).toHaveProperty(`video_${MAX_KEPT_VIDEOS}`)
  })
})

describe('keeping cuts', () => {
  it('writes the cuts of a video in the library as they are made and undone', () => {
    const store = storage()
    stop = startKeepingCuts({ store, studio: useStudio })
    useStudio.getState().loadClip(clip('one', 'asset_1'))
    expect(store.kept.has(CUTS_KEY)).toBe(false)
    cutAt(4)
    cutAt(9)
    expect(readKeptCuts(store.getItem(CUTS_KEY))).toEqual({ asset_1: [4, 9] })
    useStudio.getState().undo()
    expect(readKeptCuts(store.getItem(CUTS_KEY))).toEqual({ asset_1: [4] })
    useStudio.getState().undo()
    expect(readKeptCuts(store.getItem(CUTS_KEY))).toEqual({})
  })

  it('puts them back when the video is opened again, and keeps them through an undo', () => {
    const store = storage({ [CUTS_KEY]: JSON.stringify({ asset_1: [4, 9], asset_2: [1] }) })
    stop = startKeepingCuts({ store, studio: useStudio })
    useStudio.getState().loadClip(clip('again', 'asset_1'))
    expect(useStudio.getState().cuts).toEqual([4, 9])
    // Putting them back is not a step: there is nothing to undo.
    expect(useStudio.getState().past).toEqual([])
    cutAt(12)
    useStudio.getState().undo()
    expect(useStudio.getState().cuts).toEqual([4, 9])
    expect(readKeptCuts(store.getItem(CUTS_KEY))).toEqual({ asset_2: [1], asset_1: [4, 9] })
  })

  it('joins them with a cut made before the video got its place in the library', () => {
    const store = storage({ [CUTS_KEY]: JSON.stringify({ asset_1: [4, 9] }) })
    stop = startKeepingCuts({ store, studio: useStudio })
    useStudio.getState().loadClip(clip('fresh'))
    cutAt(15)
    useStudio.getState().setClipAsset('fresh', 'asset_1')
    expect(useStudio.getState().cuts).toEqual([4, 9, 15])
    // Undoing the cut made before they came back leaves them in place.
    useStudio.getState().undo()
    expect(useStudio.getState().cuts).toEqual([4, 9])
    useStudio.getState().redo()
    expect(useStudio.getState().cuts).toEqual([4, 9, 15])
    expect(readKeptCuts(store.getItem(CUTS_KEY))).toEqual({ asset_1: [4, 9, 15] })
  })

  it('leaves out kept cuts that do not fit the video', () => {
    const store = storage({ [CUTS_KEY]: JSON.stringify({ asset_1: [-3, 4, 4.01, 500] }) })
    stop = startKeepingCuts({ store, studio: useStudio })
    useStudio.getState().loadClip(clip('one', 'asset_1'))
    expect(useStudio.getState().cuts).toEqual([4])
  })

  it('keeps each video its own cuts, and none for a video that is not in the library', () => {
    const store = storage()
    stop = startKeepingCuts({ store, studio: useStudio })
    useStudio.getState().loadClip(clip('one', 'asset_1'))
    cutAt(4)
    useStudio.getState().loadClip(clip('two', 'asset_2'))
    expect(useStudio.getState().cuts).toEqual([])
    cutAt(7)
    useStudio.getState().loadClip(clip('sample'))
    cutAt(2)
    expect(readKeptCuts(store.getItem(CUTS_KEY))).toEqual({ asset_1: [4], asset_2: [7] })
  })

  it('goes on without storage', () => {
    const refuses = { getItem: () => { throw new Error('off') }, setItem: () => { throw new Error('full') } }
    stop = startKeepingCuts({ store: refuses, studio: useStudio })
    useStudio.getState().loadClip(clip('one', 'asset_1'))
    cutAt(4)
    expect(useStudio.getState().cuts).toEqual([4])
  })
})

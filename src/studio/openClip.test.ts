import { beforeEach, describe, expect, it } from 'vitest'
import { demoClip } from './demoProject'
import { keepOpenedClip } from './openClip'
import { useStudio } from './store'
import type { Clip } from './types'

const CLIP: Clip = { id: 'clip_a', name: 'holiday.mp4', url: 'blob:a', duration: 12.5, width: 1920, height: 1080, thumbnails: [] }
const file = () => new File([new Uint8Array([1, 2, 3])], 'holiday.mp4', { type: 'video/mp4' })
const studio = () => useStudio.getState()

beforeEach(() => {
  studio().closeClip()
  studio().loadClip({ ...CLIP })
})

describe('keeping an opened video in Assets', () => {
  it('stores the file with what is known about it and records its id on the clip', async () => {
    const stored: unknown[] = []
    await keepOpenedClip(file(), CLIP, async (blob, facts) => (stored.push([blob.name, facts]), { id: 'asset_1' }))
    expect(stored).toEqual([['holiday.mp4', { width: 1920, height: 1080, duration: 12.5 }]])
    expect(studio().clip?.sourceAssetId).toBe('asset_1')
    expect(studio().notice).toBeNull()
  })

  it('leaves the video open and says so quietly when storing fails', async () => {
    await keepOpenedClip(file(), CLIP, async () => {
      throw new Error('Not enough room in this browser')
    })
    expect(studio().clip).toMatchObject({ id: 'clip_a', url: 'blob:a' })
    expect(studio().clip?.sourceAssetId).toBeUndefined()
    expect(studio().notice).toBe('The video is open, but it could not be kept in Assets: Not enough room in this browser')
  })

  it('does not hold up the caller: a store that throws at once is still only a notice', async () => {
    const pending = keepOpenedClip(file(), CLIP, () => {
      throw new Error('storage is off')
    })
    await expect(pending).resolves.toBeUndefined()
    expect(studio().notice).toMatch(/storage is off/)
  })

  it('does nothing to a video opened since', async () => {
    let finish: (asset: { id: string }) => void = () => {}
    const pending = keepOpenedClip(file(), CLIP, () => new Promise((resolve) => (finish = resolve)))
    await Promise.resolve()
    studio().loadClip({ ...CLIP, id: 'clip_b', url: 'blob:b' })
    finish({ id: 'asset_1' })
    await pending
    expect(studio().clip?.id).toBe('clip_b')
    expect(studio().clip?.sourceAssetId).toBeUndefined()

    await keepOpenedClip(file(), CLIP, async () => {
      throw new Error('late failure')
    })
    expect(studio().notice).toBeNull()
  })

  it('clears the notice when another video is opened', async () => {
    studio().setNotice('something')
    studio().loadClip({ ...CLIP, id: 'clip_c', url: 'blob:c' })
    expect(studio().notice).toBeNull()
  })

  it('never has an asset id for the built-in sample', () => {
    expect(demoClip().sourceAssetId).toBeUndefined()
  })
})

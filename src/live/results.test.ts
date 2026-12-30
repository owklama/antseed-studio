import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import type { NewAsset } from '../library'
import { editAsset } from './assets.ts'
import { layersToRestore, moveOldVideos, openResultStore, sourceKey, storable, type StoredEdit } from './results.ts'
import { liveLayer } from './testLayer.ts'

const MP4 = new Blob([new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])], { type: 'video/mp4' })

function record(id: string, change: Partial<StoredEdit> = {}): StoredEdit {
  return { id, source: 'v1:source', sourceName: 'test.mp4', layer: liveLayer(id, { resultId: `asset_${id}` }), assetId: `asset_${id}`, onTimeline: true, savedAt: 1, ...change }
}

/** A record as the store wrote it before the asset library: the MP4 itself, keyed by the layer id. */
function oldRecord(id: string, change: Partial<StoredEdit> = {}): StoredEdit {
  const { assetId: _none, ...rest } = record(id, { layer: liveLayer(id), video: MP4, ...change })
  return rest as StoredEdit
}

describe('the result store', () => {
  it('keeps where a delivered video is across a reopen, as a reload would', async () => {
    const disk = new IDBFactory()
    await openResultStore(disk).put(record('edit_1'))
    const again = await openResultStore(disk).get('edit_1')
    expect(again?.assetId).toBe('asset_edit_1')
    expect(again?.layer.live).toMatchObject({ phase: 'delivered', resultId: 'asset_edit_1' })
  })

  it('reads a record from before the asset library with no asset id and its video intact', async () => {
    const disk = new IDBFactory()
    await openResultStore(disk).put(oldRecord('edit_old'))
    const again = await openResultStore(disk).get('edit_old')
    expect(again?.assetId).toBeNull()
    expect(again?.video?.size).toBe(16)
    expect(new Uint8Array(await again!.video!.arrayBuffer())[4]).toBe(0x66)
    expect((await openResultStore(disk).listFor('v1:source'))[0].assetId).toBeNull()
  })

  it('never stores an object URL: it would be dead after a reload', async () => {
    const store = openResultStore(new IDBFactory())
    await store.put(record('edit_1', { layer: liveLayer('edit_1', { resultUrl: 'blob:http://localhost/abc' }) }))
    expect((await store.get('edit_1'))?.layer.live?.resultUrl).toBeNull()
    expect(storable(liveLayer('x', { resultUrl: 'blob:y' })).live?.resultUrl).toBeNull()
  })

  it('lists only the edits of one original video, oldest first', async () => {
    const store = openResultStore(new IDBFactory())
    await store.put(record('edit_b', { layer: liveLayer('edit_b', {}, { createdAt: 20 }) }))
    await store.put(record('edit_a', { layer: liveLayer('edit_a', {}, { createdAt: 10 }) }))
    await store.put(record('edit_other', { source: 'v1:other' }))
    expect((await store.listFor('v1:source')).map((r) => r.id)).toEqual(['edit_a', 'edit_b'])
    expect((await store.listFor('v1:other')).map((r) => r.id)).toEqual(['edit_other'])
    expect(await store.listFor('v1:none')).toEqual([])
  })

  it('lists every record of every video', async () => {
    const store = openResultStore(new IDBFactory())
    expect(await store.all()).toEqual([])
    await store.put(record('edit_a'))
    await store.put(record('edit_other', { source: 'v1:other' }))
    expect((await store.all()).map((r) => r.id).sort()).toEqual(['edit_a', 'edit_other'])
  })

  it('patches one record, and leaves a missing one missing', async () => {
    const store = openResultStore(new IDBFactory())
    await store.put(record('edit_1'))
    await store.patch('edit_1', (r) => ({ ...r, onTimeline: false }))
    await store.patch('edit_gone', (r) => ({ ...r, onTimeline: false }))
    expect((await store.get('edit_1'))?.onTimeline).toBe(false)
    expect(await store.get('edit_gone')).toBeNull()
  })

  it('removes a record', async () => {
    const store = openResultStore(new IDBFactory())
    await store.put(record('edit_1'))
    await store.remove('edit_1')
    expect(await store.get('edit_1')).toBeNull()
  })
})

describe('naming an original video', () => {
  const bytes = (fill: number, size = 3000) => new Blob([new Uint8Array(size).fill(fill)])

  it('gives the same file the same key, whatever it is called', async () => {
    expect(await sourceKey(bytes(1))).toBe(await sourceKey(bytes(1)))
    expect(await sourceKey(bytes(1))).toMatch(/^v1:[0-9a-f]{32}$/)
  })

  it('tells two videos apart, by content and by size', async () => {
    expect(await sourceKey(bytes(1))).not.toBe(await sourceKey(bytes(2)))
    expect(await sourceKey(bytes(1, 3000))).not.toBe(await sourceKey(bytes(1, 3001)))
  })
})

describe('what comes back on load', () => {
  const url = async (assetId: string) => `blob:test/${assetId}`
  const gone = async () => null

  it('restores a delivered edit with a fresh address from the library', async () => {
    const [layer] = await layersToRestore([record('edit_1')], url)
    expect(layer).toMatchObject({ id: 'edit_1', status: 'ready', progress: 1 })
    expect(layer.live).toMatchObject({ phase: 'delivered', resultId: 'asset_edit_1', resultUrl: 'blob:test/asset_edit_1', bytes: 16, missing: false })
  })

  it('restores a delivered edit whose file was deleted as a strip with nothing to play, not as a failure', async () => {
    const [layer] = await layersToRestore([record('edit_1')], gone)
    expect(layer).toMatchObject({ id: 'edit_1', status: 'ready', progress: 1 })
    expect(layer.live).toMatchObject({ phase: 'delivered', resultId: null, resultUrl: null, missing: true, failure: null })
    const [broken] = await layersToRestore([record('edit_2')], async () => Promise.reject(new Error('library closed')))
    expect(broken.live).toMatchObject({ phase: 'delivered', missing: true })
  })

  it('leaves out a removed strip, a failed edit, and an old video still waiting to be moved', async () => {
    const records = [
      record('removed', { onTimeline: false }),
      record('failed', { layer: liveLayer('failed', { phase: 'failed', failure: { reason: 'x', charged: 'no' } }), assetId: null }),
      oldRecord('waiting'),
    ]
    expect(await layersToRestore(records, url)).toEqual([])
  })

  it('hands back an unfinished edit as it was, without a video', async () => {
    const [layer] = await layersToRestore([record('running', { layer: liveLayer('running', { phase: 'kept', resultId: null }), assetId: null })], url)
    expect(layer.live).toMatchObject({ phase: 'kept', resultUrl: null })
    expect(layer.status).toBe('rendering')
  })
})

describe('moving old videos into the asset library', () => {
  function library() {
    const added: NewAsset[] = []
    return { added, add: async (input: NewAsset) => (added.push(input), { id: `asset_${added.length}` }) }
  }

  it('moves each video once, keeps its id on the record, and empties the old copy', async () => {
    const store = openResultStore(new IDBFactory())
    await store.put(oldRecord('edit_old'))
    await store.put(record('edit_new'))
    await store.put(record('running', { layer: liveLayer('running', { phase: 'kept', resultId: null }), assetId: null }))
    const lib = library()
    expect(await moveOldVideos(store, lib.add, () => 99)).toBe(1)
    expect(lib.added).toHaveLength(1)
    expect(lib.added[0]).toMatchObject({ origin: 'edited', kind: 'video', name: 'test - Edit with prompt.mp4' })
    expect(lib.added[0].blob.size).toBe(16)
    const moved = (await store.get('edit_old'))!
    expect(moved).toMatchObject({ assetId: 'asset_1', savedAt: 99, layer: { live: { resultId: 'asset_1', resultUrl: null } } })
    expect(moved.video ?? null).toBeNull()

    expect(await moveOldVideos(store, lib.add)).toBe(0)
    expect(lib.added).toHaveLength(1)
  })

  it('leaves a video where it is when the library refuses it, and moves the rest', async () => {
    const store = openResultStore(new IDBFactory())
    await store.put(oldRecord('edit_a', { sourceName: 'a.mp4' }))
    await store.put(oldRecord('edit_b', { sourceName: 'b.mp4' }))
    let made = 0
    const add = async (input: NewAsset) => (input.name.startsWith('a') ? Promise.reject(new Error('quota exceeded')) : { id: `asset_${++made}` })
    expect(await moveOldVideos(store, add)).toBe(1)
    expect((await store.get('edit_a'))?.video?.size).toBe(16)
    expect((await store.get('edit_a'))?.assetId).toBeNull()
    expect((await store.get('edit_b'))?.assetId).toBe('asset_1')
  })
})

describe('an edit as the library stores it', () => {
  it('names it after the video and the tool, and says how it was made', () => {
    const layer = liveLayer('edit_1', { priceUsdc: '200000' }, { kind: 'relight', prompt: 'Golden hour. Keep the lamp on.' })
    const asset = editAsset(layer, 'holiday in rome.final.MOV', MP4, { madeFrom: 'asset_src', width: 832, height: 480 })
    expect(asset).toMatchObject({ origin: 'edited', kind: 'video', blob: MP4, name: 'holiday in rome.final - Relight.mp4' })
    expect(asset.meta).toEqual({ prompt: 'Golden hour. Keep the lamp on.', model: 'Example Video To Video', seller: 'Example Seller A', priceUsdc: '200000', madeWith: 'Relight', madeFrom: 'asset_src', duration: 5, width: 832, height: 480 })
  })

  it('leaves the size to the library when it is not known, and copes with no name and no prompt', () => {
    const asset = editAsset(liveLayer('edit_1', {}, { prompt: '  ' }), '  ', MP4)
    expect(asset.name).toBe('Video - Edit with prompt.mp4')
    expect(asset.meta).toMatchObject({ prompt: null, madeFrom: null })
    expect(asset.meta).not.toHaveProperty('width')
  })
})

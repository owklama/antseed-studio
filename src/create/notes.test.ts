import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { memoryNotes, openNotes, type CreateNotes, type JobNote } from './notes'

const NOTE: JobNote = {
  id: 'item_1',
  prompt: 'an ant',
  family: 'Seedance 2.0',
  service: 'seedance-2-0-text-to-video',
  sellerName: 'Sample Seller One',
  sellerPeerId: '1'.repeat(40),
  priceUsdc: '300000',
  createdAt: 5,
  width: null,
  height: null,
  duration: 5,
  madeFrom: 'asset_1',
  settings: { seconds: 5, resolution: '720p', sound: true },
  hold: null,
  note: null,
}

const KINDS: [string, () => CreateNotes][] = [
  ['in IndexedDB', () => openNotes(new IDBFactory(), 'notes-test')],
  ['in memory', () => memoryNotes()],
]

describe.each(KINDS)('the pages’ own notes, %s', (_name, make) => {
  it('remember the video being made, and forget it', async () => {
    const notes = make()
    expect(await notes.job()).toBeNull()
    await notes.setJob(NOTE)
    expect(await notes.job()).toEqual(NOTE)
    await notes.setJob({ ...NOTE, hold: 'price', note: 'Accepted above the quote' })
    expect((await notes.job())?.hold).toBe('price')
    await notes.setJob(null)
    expect(await notes.job()).toBeNull()
  })

  it('keep each result’s settings by its asset id', async () => {
    const notes = make()
    expect(await notes.settings('asset_1')).toBeNull()
    await notes.setSettings('asset_1', { size: '1024x1024', count: 2 })
    await notes.setSettings('asset_2', { seconds: 5 })
    expect(await notes.settings('asset_1')).toEqual({ size: '1024x1024', count: 2 })
    expect((await notes.settingsIds()).sort()).toEqual(['asset_1', 'asset_2'])
    await notes.dropSettings(['asset_1', 'asset_9'])
    expect(await notes.settings('asset_1')).toBeNull()
    expect(await notes.settingsIds()).toEqual(['asset_2'])
    await notes.dropSettings([])
  })
})

describe('the notes database', () => {
  it('survives being opened again, as after a reload', async () => {
    const factory = new IDBFactory()
    await openNotes(factory, 'again').setJob(NOTE)
    await openNotes(factory, 'again').setSettings('asset_1', { count: 1 })
    const later = openNotes(factory, 'again')
    expect(await later.job()).toEqual(NOTE)
    expect(await later.settings('asset_1')).toEqual({ count: 1 })
  })

  it('replaces the old database of results with the two small stores', async () => {
    const factory = new IDBFactory()
    await new Promise<void>((resolve, reject) => {
      const request = factory.open('old', 1)
      request.onupgradeneeded = () => void request.result.createObjectStore('records', { keyPath: 'id' })
      request.onsuccess = () => {
        request.result.close()
        resolve()
      }
      request.onerror = () => reject(request.error)
    })
    const notes = openNotes(factory, 'old')
    await notes.setJob(NOTE)
    expect(await notes.job()).toEqual(NOTE)
  })

  it('says so, on each call, when the browser has no IndexedDB', async () => {
    const notes = openNotes(undefined as unknown as IDBFactory | undefined, 'none')
    // `undefined` falls back to the global, which a test run does not have.
    await expect(notes.job()).rejects.toThrow()
    await expect(notes.setSettings('a', {})).rejects.toThrow()
  })
})

import { describe, expect, it } from 'vitest'
import { copyMissing, freeName, pruneWritten, type FolderHandle } from './saveFolder.ts'
import type { Asset } from './types.ts'

const named = (name: string) => Object.assign(new Error(name), { name })

/** A folder in memory. `refuse()` makes every later write fail as a browser does without leave. */
function fakeFolder(files: Record<string, Blob> = {}) {
  let refusing = false
  const folder: FolderHandle = {
    name: 'Studio files',
    async getFileHandle(name, options) {
      if (!(name in files) && !options?.create) throw named('NotFoundError')
      return {
        async createWritable() {
          if (refusing) throw named('NotAllowedError')
          return {
            async write(data) {
              files[name] = data
            },
            async close() {},
          }
        },
      }
    },
  }
  return { folder, files, refuse: () => (refusing = true) }
}

let made = 0
const asset = (name: string, mime = 'image/png'): Asset =>
  ({ id: `asset_${++made}`, name, mime, createdAt: made, kind: 'image', origin: 'uploaded' }) as Asset

const bytesOf = (assets: readonly Asset[]) => async (id: string) => (assets.some((one) => one.id === id) ? new Blob([id]) : null)

describe('freeName', () => {
  it('numbers a name the folder or this pass already has, before its ending', async () => {
    const { folder } = fakeFolder({ 'ant.png': new Blob(['x']) })
    expect(await freeName(folder, 'bee.png', new Set())).toBe('bee.png')
    expect(await freeName(folder, 'ant.png', new Set())).toBe('ant 2.png')
    expect(await freeName(folder, 'ant.png', new Set(['ant 2.png']))).toBe('ant 3.png')
    expect(await freeName(folder, 'Bee.PNG', new Set(['bee.png']))).toBe('Bee 2.PNG')
  })
})

describe('copyMissing', () => {
  it('copies every file once, under its own name with the right ending', async () => {
    const { folder, files } = fakeFolder()
    const assets = [asset('ant.png'), asset('A sunset over the hills'), asset('ant.png')]
    const first = await copyMissing(folder, assets, {}, bytesOf(assets))
    expect(first.copied).toBe(3)
    expect(Object.keys(files).sort()).toEqual(['A sunset over the hills.png', 'ant 2.png', 'ant.png'])
    expect(await files['ant 2.png'].text()).toBe(assets[2].id)

    const again = await copyMissing(folder, assets, first.written, bytesOf(assets))
    expect(again.copied).toBe(0)
    expect(Object.keys(files)).toHaveLength(3)
  })

  it('never overwrites a file already in the folder', async () => {
    const { folder, files } = fakeFolder({ 'ant.png': new Blob(['mine']) })
    const assets = [asset('ant.png')]
    await copyMissing(folder, assets, {}, bytesOf(assets))
    expect(await files['ant.png'].text()).toBe('mine')
    expect(files['ant 2.png']).toBeDefined()
  })

  it('stops when the browser refuses, and leaves the rest for the next pass', async () => {
    const { folder, files, refuse } = fakeFolder()
    const assets = [asset('one.png'), asset('two.png')]
    refuse()
    const outcome = await copyMissing(folder, assets, {}, bytesOf(assets))
    expect(outcome).toMatchObject({ refused: true, copied: 0, written: {} })
    expect(Object.keys(files)).toEqual([])
  })

  it('skips a file deleted from the library while it waited', async () => {
    const { folder, files } = fakeFolder()
    const outcome = await copyMissing(folder, [asset('gone.png')], {}, async () => null)
    expect(outcome).toMatchObject({ copied: 0, refused: false, failed: [] })
    expect(Object.keys(files)).toEqual([])
  })
})

describe('pruneWritten', () => {
  it('forgets files no longer in the library', () => {
    const kept = asset('kept.png')
    expect(pruneWritten({ [kept.id]: 'kept.png', asset_gone: 'gone.png' }, [kept])).toEqual({ [kept.id]: 'kept.png' })
  })
})

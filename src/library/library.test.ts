import { beforeEach, describe, expect, it } from 'vitest'
import { memoryBackend } from './backend.ts'
import { cleanName, createLibrary, type Library } from './library.ts'
import { connectLibrary, inUse, provideInUse, resetLibraryForTests, useLibrary, MEMORY_ONLY_NOTICE } from './store.ts'
import { LibraryError, type Described } from './types.ts'

const PICTURE: Described = { width: 1024, height: 768, duration: null, poster: 'data:image/jpeg;base64,AA' }
const FILM: Described = { width: 1280, height: 720, duration: 5.2, poster: 'data:image/jpeg;base64,BB' }

function setup(options: { quota?: number; used?: number; storage?: 'none' } = {}) {
  const backend = memoryBackend()
  const made: string[] = []
  const revoked: string[] = []
  const described: string[] = []
  let clock = 1_000
  let ids = 0
  const space = { used: options.used ?? 0, quota: options.quota ?? 1_000_000_000 }
  const lib = createLibrary({
    backend,
    describe: async (blob, kind) => {
      described.push(`${kind}:${blob.size}`)
      return kind === 'image' ? PICTURE : FILM
    },
    urls: {
      create: () => {
        const url = `blob:test/${made.length + 1}`
        made.push(url)
        return url
      },
      revoke: (url) => {
        revoked.push(url)
      },
    },
    storage:
      options.storage === 'none'
        ? undefined
        : { estimate: async () => ({ usage: space.used, quota: space.quota }), persist: async () => true, persisted: async () => false },
    now: () => (clock += 1_000),
    newId: () => `asset_${++ids}`,
  })
  return { lib, backend, made, revoked, described, space }
}

const png = (text: string, name = 'ant.png') => ({ origin: 'uploaded' as const, kind: 'image' as const, blob: new Blob([text], { type: 'image/png' }), name })
const mp4 = (text: string) => new Blob([text], { type: 'video/mp4' })

describe('adding a file', () => {
  it('stores the record with what the browser read from the file', async () => {
    const { lib, backend } = setup()
    const asset = await lib.add(png('picture bytes', '  my   ant.png '))
    expect(asset).toMatchObject({
      id: 'asset_1',
      kind: 'image',
      origin: 'uploaded',
      name: 'my ant.png',
      mime: 'image/png',
      bytes: 13,
      width: 1024,
      height: 768,
      duration: null,
      poster: PICTURE.poster,
      prompt: null,
      priceUsdc: null,
      madeFrom: null,
    })
    expect(backend.size()).toEqual({ records: 1, files: 1 })
    expect(await (await lib.bytes(asset.id))?.text()).toBe('picture bytes')
  })

  it('keeps how a made thing was made, and what it was made from', async () => {
    const { lib } = setup()
    const source = await lib.add({ origin: 'uploaded', kind: 'video', blob: mp4('source'), name: 'street.mp4' })
    const edit = await lib.add({
      origin: 'edited',
      kind: 'video',
      blob: mp4('result'),
      name: 'street, pencil sketch',
      meta: { prompt: 'pencil sketch', model: 'HappyWan', seller: 'Example Seller', priceUsdc: '159250', madeWith: 'Edit with prompt', madeFrom: source.id },
    })
    expect(edit).toMatchObject({ origin: 'edited', duration: 5.2, prompt: 'pencil sketch', model: 'HappyWan', seller: 'Example Seller', priceUsdc: '159250', madeWith: 'Edit with prompt', madeFrom: source.id })
  })

  it('trusts size and poster handed in, without opening the file', async () => {
    const { lib, described } = setup()
    const asset = await lib.add({
      origin: 'generated',
      kind: 'image',
      blob: new Blob(['x'], { type: 'image/jpeg' }),
      name: 'made',
      meta: { width: 512, height: 512, poster: null, createdAt: 42 },
    })
    expect(described).toEqual([])
    expect(asset).toMatchObject({ width: 512, height: 512, poster: null, createdAt: 42 })
  })

  it('tells the caller which step it is on', async () => {
    const { lib } = setup()
    const stages: string[] = []
    await lib.addWithOutcome(png('steps'), { onStage: (stage) => stages.push(stage) })
    expect(stages).toEqual(['checking', 'reading', 'storing'])
    stages.length = 0
    await lib.addWithOutcome(png('steps'), { onStage: (stage) => stages.push(stage) })
    expect(stages).toEqual(['checking'])
  })

  it('refuses an empty file', async () => {
    const { lib } = setup()
    await expect(lib.add(png(''))).rejects.toMatchObject({ code: 'empty' })
  })

  it('gives an unnamed file a name', async () => {
    const { lib } = setup()
    expect((await lib.add(png('x', '   '))).name).toBe('Untitled')
  })
})

describe('the same upload twice', () => {
  it('resolves to the file already here and stores nothing new', async () => {
    const { lib, backend } = setup()
    const first = await lib.addWithOutcome(png('same bytes', 'a.png'))
    const second = await lib.addWithOutcome(png('same bytes', 'b.png'))
    expect(first.duplicate).toBe(false)
    expect(second).toEqual({ asset: first.asset, duplicate: true })
    expect(backend.size()).toEqual({ records: 1, files: 1 })
  })

  it('stores once when the same file is dropped twice at the same moment', async () => {
    const { lib, backend } = setup()
    const [a, b] = await Promise.all([lib.addWithOutcome(png('twin')), lib.addWithOutcome(png('twin'))])
    expect(a.asset.id).toBe(b.asset.id)
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true])
    expect(backend.size().records).toBe(1)
  })

  it('keeps two different files of the same size apart', async () => {
    const { lib } = setup()
    await lib.add(png('aaaa'))
    await lib.add(png('bbbb'))
    expect(lib.list()).toHaveLength(2)
  })

  it('never folds a made thing into another: each paid result is its own file', async () => {
    const { lib } = setup()
    const made = { origin: 'generated' as const, kind: 'image' as const, blob: new Blob(['same'], { type: 'image/jpeg' }), name: 'made' }
    await lib.add(made)
    await lib.add(made)
    await lib.add(png('same'))
    expect(lib.list()).toHaveLength(3)
  })
})

describe('a write that fails', () => {
  it('leaves no record and no bytes behind, and says nothing was stored', async () => {
    const { lib, backend } = setup()
    backend.failNextWrite(new Error('disk on fire'))
    const failure = await lib.add(png('lost')).catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(LibraryError)
    expect(failure).toMatchObject({ code: 'write-failed' })
    expect((failure as Error).message).toContain('Nothing was stored')
    expect(lib.list()).toEqual([])
    expect(backend.size()).toEqual({ records: 0, files: 0 })
  })

  it('can be tried again, and is not mistaken for a duplicate', async () => {
    const { lib, backend } = setup()
    backend.failNextWrite()
    await expect(lib.add(png('again'))).rejects.toBeInstanceOf(LibraryError)
    const retried = await lib.addWithOutcome(png('again'))
    expect(retried.duplicate).toBe(false)
    expect(lib.list()).toHaveLength(1)
  })

  it('reports a full browser as no room', async () => {
    const { lib, backend } = setup()
    backend.failNextWrite(Object.assign(new Error('quota'), { name: 'QuotaExceededError' }))
    await expect(lib.add(png('big'))).rejects.toMatchObject({ code: 'no-room' })
  })
})

describe('room in the browser', () => {
  it('refuses before writing when the file would not fit', async () => {
    const { lib, backend } = setup({ quota: 10_000_000, used: 9_000_000 })
    const failure = await lib.add(png('x'.repeat(10))).catch((cause: unknown) => cause)
    expect(failure).toMatchObject({ code: 'no-room' })
    expect((failure as Error).message).toContain('1 MB is free')
    expect(backend.size()).toEqual({ records: 0, files: 0 })
  })

  it('writes when the browser will not say how much room there is', async () => {
    const { lib } = setup({ storage: 'none' })
    expect(await lib.space()).toBeNull()
    expect(await lib.keepFiles()).toBeNull()
    await expect(lib.add(png('x'))).resolves.toMatchObject({ bytes: 1 })
  })

  it('reports used and allowed room, and asks the browser to keep the files', async () => {
    const { lib } = setup({ quota: 48_000_000_000, used: 1_200_000_000 })
    expect(await lib.space()).toEqual({ used: 1_200_000_000, quota: 48_000_000_000 })
    expect(await lib.filesKept()).toBe(false)
    expect(await lib.keepFiles()).toBe(true)
  })
})

describe('listing', () => {
  let lib: Library
  beforeEach(async () => {
    lib = setup().lib
    await lib.add(png('one', 'Ant portrait.png'))
    await lib.add({ origin: 'generated', kind: 'image', blob: new Blob(['three33'], { type: 'image/jpeg' }), name: 'made picture', meta: { prompt: 'a green ANT carrying a seed' } })
    await lib.add({ origin: 'edited', kind: 'video', blob: mp4('a longer video file'), name: 'street sketch', meta: { prompt: 'pencil sketch' } })
    await lib.add({ origin: 'uploaded', kind: 'video', blob: mp4('clip'), name: 'street.mp4' })
  })

  it('is newest first unless asked otherwise', () => {
    expect(lib.list().map((asset) => asset.name)).toEqual(['street.mp4', 'street sketch', 'made picture', 'Ant portrait.png'])
    expect(lib.list({}, 'oldest').map((asset) => asset.name)).toEqual(['Ant portrait.png', 'made picture', 'street sketch', 'street.mp4'])
    expect(lib.list({}, 'largest').map((asset) => asset.name)).toEqual(['street sketch', 'made picture', 'street.mp4', 'Ant portrait.png'])
  })

  it('filters by where a file came from and by what it is', () => {
    expect(lib.list({ origin: 'uploaded' }).map((asset) => asset.name)).toEqual(['street.mp4', 'Ant portrait.png'])
    expect(lib.list({ origin: 'edited' })).toHaveLength(1)
    expect(lib.list({ kind: 'image' }).map((asset) => asset.name)).toEqual(['made picture', 'Ant portrait.png'])
    expect(lib.list({ origin: 'uploaded', kind: 'video' }).map((asset) => asset.name)).toEqual(['street.mp4'])
    expect(lib.list({ origin: 'all', kind: 'all' })).toHaveLength(4)
  })

  it('searches names and prompts, any case, every word', () => {
    expect(lib.list({ search: 'ant' }).map((asset) => asset.name)).toEqual(['made picture', 'Ant portrait.png'])
    expect(lib.list({ search: 'SEED green' }).map((asset) => asset.name)).toEqual(['made picture'])
    expect(lib.list({ search: 'street sketch' }).map((asset) => asset.name)).toEqual(['street sketch'])
    expect(lib.list({ search: 'nothing like it' })).toEqual([])
    expect(lib.list({ search: '   ' })).toHaveLength(4)
  })
})

describe('renaming', () => {
  it('stores the cleaned name and tells listeners', async () => {
    const { lib, backend } = setup()
    const asset = await lib.add(png('x'))
    const seen: string[][] = []
    lib.onChange((assets) => seen.push(assets.map((each) => each.name)))
    const renamed = await lib.rename(asset.id, '  The   gate ')
    expect(renamed.name).toBe('The gate')
    expect(seen).toEqual([['The gate']])
    expect((await backend.readAll())[0].name).toBe('The gate')
  })

  it('refuses an empty name and a file that is gone', async () => {
    const { lib } = setup()
    const asset = await lib.add(png('x'))
    await expect(lib.rename(asset.id, '   ')).rejects.toMatchObject({ code: 'bad-name' })
    await expect(lib.rename('asset_missing', 'name')).rejects.toMatchObject({ code: 'not-found' })
  })

  it('cuts an endless name', () => {
    expect(cleanName('a'.repeat(500))).toHaveLength(120)
  })
})

describe('removing', () => {
  it('removes records and bytes together, one or many', async () => {
    const { lib, backend } = setup()
    const a = await lib.add(png('a'))
    const b = await lib.add(png('b'))
    const c = await lib.add(png('c'))
    await lib.remove(a.id)
    expect(backend.size()).toEqual({ records: 2, files: 2 })
    await lib.remove([b.id, c.id, 'asset_missing'])
    expect(backend.size()).toEqual({ records: 0, files: 0 })
    expect(lib.list()).toEqual([])
    expect(await lib.bytes(a.id)).toBeNull()
  })

  it('lets the same upload be added again afterwards', async () => {
    const { lib } = setup()
    const first = await lib.add(png('again'))
    await lib.remove(first.id)
    const second = await lib.addWithOutcome(png('again'))
    expect(second.duplicate).toBe(false)
  })
})

describe('object URLs', () => {
  it('makes one URL per file and reuses it', async () => {
    const { lib, made } = setup()
    const asset = await lib.add(png('x'))
    const [first, second] = await Promise.all([lib.urlFor(asset.id), lib.urlFor(asset.id)])
    expect(first).toBe('blob:test/1')
    expect(second).toBe(first)
    expect(await lib.urlFor(asset.id)).toBe(first)
    expect(made).toHaveLength(1)
  })

  it('takes the URL back when the file is removed, and makes none for a file that is gone', async () => {
    const { lib, made, revoked } = setup()
    const kept = await lib.add(png('kept'))
    const gone = await lib.add(png('gone'))
    await lib.urlFor(kept.id)
    const url = await lib.urlFor(gone.id)
    await lib.remove(gone.id)
    expect(revoked).toEqual([url])
    expect(await lib.urlFor(gone.id)).toBeNull()
    expect(await lib.urlFor('asset_missing')).toBeNull()
    expect(made).toHaveLength(2)
  })

  it('makes no URL for a file removed while its bytes were being read', async () => {
    const backend = memoryBackend()
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const made: string[] = []
    const lib = createLibrary({
      backend: { ...backend, readBytes: async (id) => (await held, backend.readBytes(id)) },
      describe: async () => PICTURE,
      urls: { create: () => (made.push('blob:late'), 'blob:late'), revoke: () => {} },
      storage: undefined,
    })
    const asset = await lib.add(png('x'))
    const pending = lib.urlFor(asset.id)
    await lib.remove(asset.id)
    release()
    expect(await pending).toBeNull()
    expect(made).toEqual([])
  })
})

describe('reading what was stored', () => {
  it('brings the files back in a new session', async () => {
    const backend = memoryBackend()
    const first = createLibrary({ backend, describe: async () => PICTURE, storage: undefined })
    const asset = await first.add(png('kept across reloads'))
    const second = createLibrary({ backend, describe: async () => PICTURE, storage: undefined })
    expect(second.list()).toEqual([])
    expect(await second.load()).toEqual([asset])
    expect(second.get(asset.id)).toEqual(asset)
  })
})

describe('the library as the app sees it', () => {
  beforeEach(() => resetLibraryForTests())

  it('shows the stored files and follows changes', async () => {
    const { lib } = setup({ quota: 48_000_000_000, used: 1_200_000_000 })
    await lib.add(png('before'))
    connectLibrary(lib)
    expect(useLibrary.getState().status).toBe('loading')
    await lib.load()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(useLibrary.getState()).toMatchObject({ status: 'ready', durable: false, notice: MEMORY_ONLY_NOTICE, kept: false })
    expect(useLibrary.getState().assets).toHaveLength(1)
    expect(useLibrary.getState().space).toEqual({ used: 1_200_000_000, quota: 48_000_000_000 })
    await lib.add(png('after'))
    expect(useLibrary.getState().assets).toHaveLength(2)
  })

  it('says so when files will not outlast the tab, and not when they will', async () => {
    const durable = createLibrary({ backend: { ...memoryBackend(), durable: true }, storage: undefined })
    connectLibrary(durable)
    expect(useLibrary.getState()).toMatchObject({ durable: true, notice: null })
  })

  it('asks every part of the app whether a file is in use', () => {
    expect(inUse('asset_1')).toBe(false)
    const stop = provideInUse((id) => id === 'asset_1')
    provideInUse(() => false)
    expect(inUse('asset_1')).toBe(true)
    expect(inUse('asset_2')).toBe(false)
    stop()
    expect(inUse('asset_1')).toBe(false)
  })
})

describe('two tabs on the same files', () => {
  /** Two libraries over one store, each hearing the other as tabs do. */
  function tabs() {
    const backend = memoryBackend()
    const heard: (() => void)[][] = [[], []]
    const revoked: string[] = []
    const open = (tab: 0 | 1) => {
      let ids = 0
      return createLibrary({
        backend,
        describe: async () => PICTURE,
        urls: { create: () => `blob:tab${tab}/${ids}`, revoke: (url) => void revoked.push(url) },
        storage: undefined,
        newId: () => `asset_${tab}_${++ids}`,
        peers: {
          announce: () => heard[1 - tab].forEach((changed) => changed()),
          listen: (changed) => void heard[tab].push(changed),
        },
      })
    }
    return { one: open(0), two: open(1), revoked }
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('shows a file the other tab added, and one it renamed', async () => {
    const { one, two } = tabs()
    await one.load()
    const added = await two.add(png('from the other tab'))
    await settled()
    expect(one.list().map((asset) => asset.name)).toEqual(['ant.png'])
    await two.rename(added.id, 'queen.png')
    await settled()
    expect(one.get(added.id)?.name).toBe('queen.png')
  })

  it('drops a file the other tab deleted, with its address, and tells its listeners', async () => {
    const { one, two, revoked } = tabs()
    const asset = await one.add(png('picture'))
    const url = await one.urlFor(asset.id)
    const seen: number[] = []
    one.onChange((assets) => seen.push(assets.length))
    await two.remove(asset.id)
    await settled()
    expect(one.list()).toEqual([])
    expect(seen.at(-1)).toBe(0)
    expect(revoked).toEqual([url])
  })

  it('stores an upload again once the other tab has deleted the first copy', async () => {
    const { one, two } = tabs()
    const first = await one.add(png('the same picture'))
    await two.remove(first.id)
    await settled()
    const { asset, duplicate } = await one.addWithOutcome(png('the same picture'))
    expect(duplicate).toBe(false)
    expect(await one.bytes(asset.id)).not.toBeNull()
  })

  it('keeps a file this tab stores while the other tab\'s change is being read', async () => {
    const { one, two } = tabs()
    await one.load()
    const [mine] = await Promise.all([one.add(png('mine', 'mine.png')), two.add(png('theirs', 'theirs.png'))])
    await settled()
    expect(one.list().map((asset) => asset.name).sort()).toEqual(['mine.png', 'theirs.png'])
    expect(one.get(mine.id)).not.toBeNull()
    expect(two.list()).toHaveLength(2)
  })
})

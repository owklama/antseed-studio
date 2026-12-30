import type { LibraryBackend } from './backend.ts'
import { describeInBrowser } from './describe.ts'
import { formatBytes } from './format.ts'
import { contentHash } from './hash.ts'
import { queryAssets } from './query.ts'
import { filesKept, fits, freeSpace, keepFiles, readSpace, type StorageLike } from './space.ts'
import { LibraryError, type Asset, type AssetFilter, type AssetKind, type AssetSort, type Described, type NewAsset, type Space } from './types.ts'
import { newId as randomId } from '../lib/id.ts'

/** The few outside things the library touches. Each has a browser default; tests hand in plain ones. */
export interface LibraryDeps {
  backend: LibraryBackend
  /** Reads a file's size, length and poster. */
  describe?: (blob: Blob, kind: AssetKind) => Promise<Described>
  hash?: (blob: Blob) => Promise<string>
  urls?: { create(blob: Blob): string; revoke(url: string): void }
  /** `navigator.storage`, where there is one. */
  storage?: StorageLike
  now?: () => number
  newId?: () => string
  /** The way to the other tabs that have the same library open. None in tests and where files last only as long as the tab. */
  peers?: LibraryPeers
}

/** Tabs on the same stored files tell each other when they change them, so no tab shows a list that is no longer true. */
export interface LibraryPeers {
  /** Tells the other tabs that the stored files changed. */
  announce(): void
  /** Calls `changed` when another tab says so. */
  listen(changed: () => void): void
}

export const LIBRARY_CHANNEL = 'antseed-studio-library'

/** The browser's own channel between tabs, or nothing where there is none. */
export function browserPeers(): LibraryPeers | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined
  const channel = new BroadcastChannel(LIBRARY_CHANNEL)
  return {
    announce: () => channel.postMessage('changed'),
    listen: (changed) => {
      channel.onmessage = () => changed()
    },
  }
}

/** The steps of storing a file, in order. A duplicate stops after 'checking'. */
export type AddStage = 'checking' | 'reading' | 'storing'

export interface AddOptions {
  /** Called as each step starts, for a progress line. */
  onStage?: (stage: AddStage) => void
}

export interface AddOutcome {
  asset: Asset
  /** True when the same upload was already here and nothing new was stored. */
  duplicate: boolean
}

export interface Library {
  /** False when the files last only until the tab closes. */
  readonly durable: boolean
  /** Reads what is stored. Safe to call more than once; every other call waits for it by itself. */
  load(): Promise<readonly Asset[]>
  /**
   * Stores a file. Resolves only after the record and its bytes are safely
   * written, so a caller holding a paid result may forget its job as soon as
   * this resolves. An upload identical to one already here resolves to that one.
   */
  add(input: NewAsset): Promise<Asset>
  addWithOutcome(input: NewAsset, options?: AddOptions): Promise<AddOutcome>
  /** What is loaded now, filtered and sorted (newest first by default). */
  list(filter?: AssetFilter, sort?: AssetSort): Asset[]
  get(id: string): Asset | null
  /** The file itself. */
  bytes(id: string): Promise<Blob | null>
  /** An object URL for the file, made once and reused; taken back when the asset is removed. */
  urlFor(id: string): Promise<string | null>
  rename(id: string, name: string): Promise<Asset>
  remove(ids: string | readonly string[]): Promise<void>
  /** Calls `listener` with the whole list after every change. Returns the unsubscribe. */
  onChange(listener: (assets: readonly Asset[]) => void): () => void
  /** Room used and allowed in this browser, or null when it will not say. */
  space(): Promise<Space | null>
  /** Asks the browser to keep the files when the device runs low on room: true, false, or null when it cannot be asked. */
  keepFiles(): Promise<boolean | null>
  filesKept(): Promise<boolean | null>
}

export const MAX_NAME = 120

/** A name as it is stored: one line, trimmed, never empty, never endless. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
}

function isQuotaError(cause: unknown): boolean {
  const name = (cause as { name?: unknown } | null)?.name
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
}

export function createLibrary(deps: LibraryDeps): Library {
  const {
    backend,
    describe = describeInBrowser,
    hash = contentHash,
    urls = { create: (blob: Blob) => URL.createObjectURL(blob), revoke: (url: string) => URL.revokeObjectURL(url) },
    now = Date.now,
    newId = () => randomId('asset'),
  } = deps
  const storage = 'storage' in deps ? deps.storage : (globalThis.navigator?.storage as StorageLike | undefined)
  const { peers } = deps

  let assets: Asset[] = []
  let loading: Promise<void> | null = null
  const listeners = new Set<(assets: readonly Asset[]) => void>()
  const objectUrls = new Map<string, string>()
  const pendingUrls = new Map<string, Promise<string | null>>()
  /** Uploads being stored right now, by content, so the same file dropped twice at once is stored once. */
  const uploading = new Map<string, Promise<AddOutcome>>()

  const emit = () => {
    const snapshot = assets
    for (const listener of listeners) listener(snapshot)
  }

  const read = (): Promise<void> => {
    loading ??= backend
      .readAll()
      .then((stored) => {
        assets = stored
        emit()
      })
      .catch((cause) => {
        // Let a later call try again instead of failing forever on one bad read.
        loading = null
        throw cause
      })
    return loading
  }
  // Resolves to the list as it is now, not as it was when first read.
  const load = (): Promise<readonly Asset[]> => read().then(() => assets)

  const find = (id: string) => assets.find((asset) => asset.id === id) ?? null

  /** Counts this tab's own changes, so a list read while one was being made is read again. */
  let changes = 0
  const changed = () => {
    changes += 1
    emit()
    peers?.announce()
  }

  /** Another tab changed the stored files: the list is read again, and what it no longer holds is let go. */
  let rereading: Promise<void> | null = null
  const reread = (): Promise<void> => {
    rereading ??= (async () => {
      await read()
      for (;;) {
        const before = changes
        const stored = await backend.readAll()
        if (changes !== before) continue
        const alive = new Set(stored.map((asset) => asset.id))
        for (const [id, url] of objectUrls) {
          if (alive.has(id)) continue
          urls.revoke(url)
          objectUrls.delete(id)
        }
        assets = stored
        emit()
        return
      }
    })()
      .catch(() => {
        // The list stays as it was; the next change tries again.
      })
      .finally(() => {
        rereading = null
      })
    return rereading
  }
  peers?.listen(() => void reread())

  async function store(input: NewAsset, contentId: string, onStage?: AddOptions['onStage']): Promise<AddOutcome> {
    const { origin, kind, blob, meta = {} } = input
    const space = await readSpace(storage)
    if (!fits(blob.size, space)) {
      throw new LibraryError(
        'no-room',
        `Not enough room in this browser: the file is ${formatBytes(blob.size)} and ${formatBytes(space ? freeSpace(space) : 0)} is free. Delete some files, or download and remove ones you no longer need here.`,
      )
    }
    onStage?.('reading')
    // Size and poster handed in are trusted; otherwise the file is opened once to find them.
    const known = meta.width !== undefined && meta.height !== undefined && meta.poster !== undefined
    const seen: Described = known ? { width: 0, height: 0, duration: null, poster: null } : await describe(blob, kind)
    const asset: Asset = {
      id: newId(),
      kind,
      origin,
      name: cleanName(input.name) || 'Untitled',
      mime: blob.type || (kind === 'image' ? 'image/png' : 'video/mp4'),
      bytes: blob.size,
      width: meta.width ?? seen.width,
      height: meta.height ?? seen.height,
      duration: kind === 'video' ? (meta.duration ?? seen.duration) : null,
      createdAt: meta.createdAt ?? now(),
      poster: meta.poster ?? seen.poster,
      hash: contentId,
      prompt: meta.prompt ?? null,
      model: meta.model ?? null,
      seller: meta.seller ?? null,
      priceUsdc: meta.priceUsdc ?? null,
      madeWith: meta.madeWith ?? null,
      madeFrom: meta.madeFrom ?? null,
    }
    onStage?.('storing')
    try {
      await backend.write(asset, blob)
    } catch (cause) {
      if (isQuotaError(cause)) {
        throw new LibraryError('no-room', 'This browser has no room left for the file. Nothing was stored. Delete some files and try again.')
      }
      const reason = cause instanceof Error && cause.message ? cause.message : 'the browser refused the write'
      throw new LibraryError('write-failed', `The file could not be stored (${reason}). Nothing was stored.`)
    }
    assets = [...assets, asset]
    changed()
    return { asset, duplicate: false }
  }

  async function addWithOutcome(input: NewAsset, { onStage }: AddOptions = {}): Promise<AddOutcome> {
    if (input.blob.size === 0) throw new LibraryError('empty', 'That file is empty.')
    onStage?.('checking')
    await load()
    const contentId = await hash(input.blob)
    if (input.origin !== 'uploaded') return store(input, contentId, onStage)

    const same = assets.find((asset) => asset.origin === 'uploaded' && asset.hash === contentId && asset.bytes === input.blob.size)
    if (same) return { asset: same, duplicate: true }
    const inFlight = uploading.get(contentId)
    if (inFlight) return inFlight.then(({ asset }) => ({ asset, duplicate: true }))
    const storing = store(input, contentId, onStage).finally(() => uploading.delete(contentId))
    uploading.set(contentId, storing)
    return storing
  }

  return {
    durable: backend.durable,
    load,
    addWithOutcome,
    add: (input) => addWithOutcome(input).then(({ asset }) => asset),
    list: (filter, sort) => queryAssets(assets, filter, sort),
    get: find,
    async bytes(id) {
      await load()
      return find(id) ? backend.readBytes(id) : null
    },
    async urlFor(id) {
      await load()
      if (!find(id)) return null
      const made = objectUrls.get(id)
      if (made) return made
      let pending = pendingUrls.get(id)
      if (!pending) {
        pending = backend
          .readBytes(id)
          .then((blob) => {
            // Removed while its bytes were being read: no URL is made for a file that is gone.
            if (!blob || !find(id)) return null
            const url = urls.create(blob)
            objectUrls.set(id, url)
            return url
          })
          .finally(() => pendingUrls.delete(id))
        pendingUrls.set(id, pending)
      }
      return pending
    },
    async rename(id, name) {
      await load()
      const asset = find(id)
      if (!asset) throw new LibraryError('not-found', 'That file is no longer in the library.')
      const cleaned = cleanName(name)
      if (!cleaned) throw new LibraryError('bad-name', 'A file needs a name.')
      if (cleaned === asset.name) return asset
      const renamed = { ...asset, name: cleaned }
      await backend.update(renamed)
      assets = assets.map((other) => (other.id === id ? renamed : other))
      changed()
      return renamed
    },
    async remove(ids) {
      await load()
      const wanted = new Set(typeof ids === 'string' ? [ids] : ids)
      const gone = assets.filter((asset) => wanted.has(asset.id)).map((asset) => asset.id)
      if (gone.length === 0) return
      await backend.remove(gone)
      for (const id of gone) {
        const url = objectUrls.get(id)
        if (url) urls.revoke(url)
        objectUrls.delete(id)
      }
      assets = assets.filter((asset) => !wanted.has(asset.id))
      changed()
    },
    onChange(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    space: () => readSpace(storage),
    keepFiles: () => keepFiles(storage),
    filesKept: () => filesKept(storage),
  }
}

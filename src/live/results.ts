/**
 * What this browser remembers of each real edit: one record per edit in
 * IndexedDB, holding the layer as it sits on the timeline and, once delivered,
 * the id of its MP4 in the asset library (src/library), which is the one
 * place files live. A paid result is stored in the library BEFORE its job is
 * forgotten, so a reload, a crash or a hot refresh never loses a video that
 * was charged.
 *
 * Records are grouped by the video they were made from (`sourceKey`), so
 * opening the same file again brings its real edits back, and only those.
 * The demo project's sample edits are never stored.
 *
 * `ResultStore` is the whole surface of this database, and nothing else in the
 * app touches it; the live store receives one through `LiveDeps.results`
 * (made in browserDeps.ts). Records written before the library existed hold
 * the MP4 itself (`video`); `moveOldVideos` moves those into the library once.
 */
import type { AssetPort } from './assets.ts'
import { editAsset } from './assets.ts'
import type { EditLayer, LiveEdit } from '../studio/types'
import { done, finished } from '../lib/idb.ts'

export const RESULTS_DB = 'antseed-studio-live'
const STORE = 'edits'
const BY_SOURCE = 'source'

export interface StoredEdit {
  /** The layer's id. */
  id: string
  /** Which original video the edit belongs to (its source key). */
  source: string
  /** That video's file name, as the user knows it. */
  sourceName: string
  /** The layer as last seen. `live.resultUrl` is always null here: object URLs die with the page. */
  layer: EditLayer
  /** The finished MP4's id in the asset library; null until delivered. */
  assetId: string | null
  /**
   * The original video's id in the asset library when the edit started, if it
   * was stored there. The result's sound is taken from it when the video is
   * not the one open as the result arrives (after a reload, or with another
   * video open). Absent in older records.
   */
  sourceAssetId?: string | null
  /** Only in a record written before the asset library existed: the MP4 itself. Emptied once it has been moved there. */
  video?: Blob | null
  /**
   * False once the user removed the strip. The video stays in Assets (it was
   * paid for and the removal can be undone) but the edit is not put back on load.
   */
  onTimeline: boolean
  savedAt: number
}

export interface ResultStore {
  put(record: StoredEdit): Promise<void>
  get(id: string): Promise<StoredEdit | null>
  /** Change one record in a single transaction. Does nothing when it is not there. */
  patch(id: string, change: (record: StoredEdit) => StoredEdit): Promise<void>
  /** Every record of one original video, oldest first. */
  listFor(source: string): Promise<StoredEdit[]>
  /** Every record there is, in no particular order. */
  all(): Promise<StoredEdit[]>
  remove(id: string): Promise<void>
}

/** A record as it is read: one written before `assetId` existed has none yet. */
function readable(record: StoredEdit): StoredEdit {
  return { ...record, assetId: record.assetId ?? null }
}

/** A layer as it is stored: no object URL. */
export function storable(layer: EditLayer): EditLayer {
  return layer.live ? { ...layer, live: { ...layer.live, resultUrl: null } } : { ...layer }
}

export function openResultStore(factory: IDBFactory = globalThis.indexedDB, name = RESULTS_DB): ResultStore {
  let opened: Promise<IDBDatabase> | null = null
  const database = (): Promise<IDBDatabase> => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (!factory) return reject(new Error('This browser has no storage for results (IndexedDB is off)'))
      const request = factory.open(name, 1)
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(STORE, { keyPath: 'id' })
        store.createIndex(BY_SOURCE, 'source', { unique: false })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('The browser storage could not be opened'))
      request.onblocked = () => reject(new Error('The browser storage is held by another tab'))
    }).catch((cause) => {
      // Let a later call try again instead of failing forever on one bad open.
      opened = null
      throw cause
    })
    return opened
  }

  return {
    async put(record) {
      const transaction = (await database()).transaction(STORE, 'readwrite')
      transaction.objectStore(STORE).put({ ...record, layer: storable(record.layer) })
      await finished(transaction)
    },
    async get(id) {
      const transaction = (await database()).transaction(STORE, 'readonly')
      const found = (await done(transaction.objectStore(STORE).get(id))) as StoredEdit | undefined
      return found ? readable(found) : null
    },
    async patch(id, change) {
      const transaction = (await database()).transaction(STORE, 'readwrite')
      const store = transaction.objectStore(STORE)
      const current = (await done(store.get(id))) as StoredEdit | undefined
      if (current) {
        const next = change(readable(current))
        store.put({ ...next, layer: storable(next.layer) })
      }
      await finished(transaction)
    },
    async listFor(source) {
      const transaction = (await database()).transaction(STORE, 'readonly')
      const records = (await done(transaction.objectStore(STORE).index(BY_SOURCE).getAll(source))) as StoredEdit[]
      return records.map(readable).sort((a, b) => a.layer.createdAt - b.layer.createdAt)
    },
    async all() {
      const transaction = (await database()).transaction(STORE, 'readonly')
      return ((await done(transaction.objectStore(STORE).getAll())) as StoredEdit[]).map(readable)
    },
    async remove(id) {
      const transaction = (await database()).transaction(STORE, 'readwrite')
      transaction.objectStore(STORE).delete(id)
      await finished(transaction)
    },
  }
}

const SAMPLE_BYTES = 1024 * 1024

/**
 * Names an original video by what is in it, so the same file opened twice (or
 * after a reload) is the same source, whatever it is called. A SHA-256 over
 * the file's size and its first and last megabyte: cheap for a large file and
 * enough to tell two videos apart.
 */
export async function sourceKey(file: Blob): Promise<string> {
  const head = new Uint8Array(await file.slice(0, SAMPLE_BYTES).arrayBuffer())
  const tail = new Uint8Array(await file.slice(Math.max(SAMPLE_BYTES, file.size - SAMPLE_BYTES)).arrayBuffer())
  const bytes = new Uint8Array(8 + head.length + tail.length)
  new DataView(bytes.buffer).setBigUint64(0, BigInt(file.size))
  bytes.set(head, 8)
  bytes.set(tail, 8 + head.length)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return `v1:${Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

/**
 * The layers to put back for one original video. A delivered edit gets its
 * playable address from the asset library. If its file was deleted there, it
 * still comes back, as a delivered strip with nothing to play (`live.missing`).
 * A record still marked as running is handed back as it was; the caller
 * decides what it is now (a job to resume, or an edit that never started).
 */
export async function layersToRestore(records: readonly StoredEdit[], urlOf: (assetId: string) => Promise<string | null>): Promise<EditLayer[]> {
  const layers: EditLayer[] = []
  for (const record of records) {
    const live = record.layer.live
    // A failed edit cost nothing and left nothing to show; it does not come back.
    if (!record.onTimeline || !live || live.phase === 'failed') continue
    if (live.phase !== 'delivered') {
      layers.push({ ...record.layer, live: { ...live, resultUrl: null } })
      continue
    }
    // Its video is still waiting to be moved into the library: left out until the next start moves it.
    if (!record.assetId && record.video) continue
    const resultUrl = record.assetId ? await urlOf(record.assetId).catch(() => null) : null
    const result: Partial<LiveEdit> = resultUrl ? { resultId: record.assetId, resultUrl, missing: false } : { resultId: null, resultUrl: null, missing: true }
    layers.push({ ...record.layer, status: 'ready', progress: 1, live: { ...live, ...result } })
  }
  return layers
}

/**
 * One-time move of the videos that records from before the asset library
 * hold themselves: each goes into the library and its record keeps the id.
 * A record that cannot be moved now (no room, say) is left as it is and tried
 * again on the next start. Returns how many were moved.
 */
export async function moveOldVideos(results: ResultStore, add: AssetPort['add'], now: () => number = Date.now): Promise<number> {
  let moved = 0
  for (const record of await results.all()) {
    if (!record.video || record.assetId) continue
    try {
      const asset = await add(editAsset(record.layer, record.sourceName, record.video))
      const live = record.layer.live
      await results.put({ ...record, assetId: asset.id, video: null, layer: live ? { ...record.layer, live: { ...live, resultId: asset.id } } : record.layer, savedAt: now() })
      moved += 1
    } catch {
      // Left for the next start.
    }
  }
  return moved
}

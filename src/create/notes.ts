/**
 * The little the Image and Video pages keep for themselves.
 *
 * Everything made goes to the shared asset library (`src/library`), which the
 * Assets page shows too. That library has no place for two things, and only
 * those are kept here, in a small IndexedDB database of this page's own:
 *
 * - the video that is being made right now: what the composer knew when it was
 *   asked for (the family's name, the seller's name, the settings, the frame it
 *   starts from), so a reload can show and resume it. The job itself (its id at
 *   the seller, its price) is remembered by `src/network/videoGen`.
 * - the composer's settings for each result, by asset id, for "use these
 *   settings again".
 *
 * Losing either loses no file and no money: a result is in the library before
 * its job is forgotten.
 */
import { done, finished } from '../lib/idb'

export type CreateKind = 'image' | 'video'

/** The composer's settings for one result: size and count, or length, resolution, shape and sound. */
export type ResultSettings = Record<string, string | number | boolean>

/** What the page knew about the video being made that the saved job does not carry. */
export interface JobNote {
  /** The job's tag, which is also the id of its entry on the page. */
  id: string
  prompt: string
  /** The model family as the menus name it, and the model id that was sent. */
  family: string
  service: string
  sellerName: string
  sellerPeerId: string
  /** USDC base units as a decimal string: the price the seller accepted, or the quote until it has. */
  priceUsdc: string
  createdAt: number
  /** Pixels of the first frame, when there is one. */
  width: number | null
  height: number | null
  /** Seconds asked for. */
  duration: number | null
  /** The library picture it starts from, or null. */
  madeFrom: string | null
  settings: ResultSettings
  /** `price`: the seller accepted above the quote and the user has not yet said yes. */
  hold: 'price' | null
  /** The line shown with `hold`. */
  note: string | null
}

export interface CreateNotes {
  job(): Promise<JobNote | null>
  /** Remember the video being made, or forget it with null. */
  setJob(note: JobNote | null): Promise<void>
  settings(assetId: string): Promise<ResultSettings | null>
  setSettings(assetId: string, settings: ResultSettings): Promise<void>
  dropSettings(assetIds: readonly string[]): Promise<void>
  /** The asset ids that have settings, so ones whose file is gone can be dropped. */
  settingsIds(): Promise<string[]>
}

export const NOTES_DB = 'antseed-studio-create'
// Version 1 held the results themselves, before they moved to the shared library. Nobody had data in it.
const VERSION = 2
const JOB = 'job'
const SETTINGS = 'settings'
const JOB_KEY = 'video'

/** The notes in IndexedDB. The database is opened on first use, so making this costs nothing. */
export function openNotes(factory: IDBFactory | undefined = globalThis.indexedDB, name = NOTES_DB): CreateNotes {
  let opening: Promise<IDBDatabase> | null = null
  const database = (): Promise<IDBDatabase> => {
    if (!factory) return Promise.reject(new Error('this browser has no IndexedDB'))
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(name, VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const old of Array.from(db.objectStoreNames)) db.deleteObjectStore(old)
        db.createObjectStore(JOB)
        db.createObjectStore(SETTINGS)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be opened'))
      request.onblocked = () => reject(new Error('IndexedDB is held by another tab'))
    }).catch((cause) => {
      // Let a later call try again.
      opening = null
      throw cause
    })
    return opening
  }

  async function write(storeName: string, change: (store: IDBObjectStore) => void): Promise<void> {
    const transaction = (await database()).transaction(storeName, 'readwrite')
    const settled = finished(transaction)
    change(transaction.objectStore(storeName))
    await settled
  }
  const read = async <T,>(storeName: string, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    done(ask((await database()).transaction(storeName, 'readonly').objectStore(storeName)))

  return {
    job: async () => ((await read(JOB, (store) => store.get(JOB_KEY))) as JobNote | undefined) ?? null,
    setJob: (note) => write(JOB, (store) => void (note ? store.put(note, JOB_KEY) : store.delete(JOB_KEY))),
    settings: async (assetId) => ((await read(SETTINGS, (store) => store.get(assetId))) as ResultSettings | undefined) ?? null,
    setSettings: (assetId, settings) => write(SETTINGS, (store) => void store.put(settings, assetId)),
    dropSettings: async (assetIds) => {
      if (assetIds.length > 0) await write(SETTINGS, (store) => assetIds.forEach((id) => void store.delete(id)))
    },
    settingsIds: async () => (await read(SETTINGS, (store) => store.getAllKeys())).map(String),
  }
}

/** The same notes in memory: for tests, and for a browser with storage switched off. */
export function memoryNotes(): CreateNotes {
  let job: JobNote | null = null
  const settings = new Map<string, ResultSettings>()
  return {
    job: async () => (job ? { ...job } : null),
    setJob: async (note) => void (job = note ? { ...note } : null),
    settings: async (assetId) => settings.get(assetId) ?? null,
    setSettings: async (assetId, value) => void settings.set(assetId, { ...value }),
    dropSettings: async (assetIds) => assetIds.forEach((id) => void settings.delete(id)),
    settingsIds: async () => [...settings.keys()],
  }
}

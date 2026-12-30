import type { LibraryBackend } from './backend.ts'
import type { Asset } from './types.ts'
import { done, finished } from '../lib/idb.ts'

export const LIBRARY_DB = 'antseed-studio-library'
const RECORDS = 'assets'
const FILES = 'files'

/*
  Records and bytes both live in IndexedDB, in two stores written inside one
  transaction. That is what makes an asset atomic: the browser commits the
  record and the file together or not at all. The origin private file system
  would hold large videos just as well, but it is a second place with its own
  failures, and keeping the two in step would need clean-up code that a single
  transaction makes unnecessary. Browsers keep a stored Blob on disk, not in
  memory, so a long video costs no more here than there.
*/

function open(factory: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RECORDS, { keyPath: 'id' })
      request.result.createObjectStore(FILES)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The browser storage could not be opened'))
    request.onblocked = () => reject(new Error('The browser storage is held by another tab'))
  })
}

/**
 * Opens the library's database. Rejects when the browser has no IndexedDB or
 * refuses to open it (some private windows), so the caller can fall back to
 * memory and say so.
 */
export async function openIdbBackend(
  factory: IDBFactory | undefined = globalThis.indexedDB,
  name = LIBRARY_DB,
): Promise<LibraryBackend> {
  if (!factory) throw new Error('This browser has no storage for files (IndexedDB is off)')
  const database = await open(factory, name)

  return {
    durable: true,
    async readAll() {
      const transaction = database.transaction(RECORDS, 'readonly')
      return (await done(transaction.objectStore(RECORDS).getAll())) as Asset[]
    },
    async write(asset, blob) {
      // "strict" asks the browser to report success only after the data is on disk, where it is supported.
      const transaction = database.transaction([RECORDS, FILES], 'readwrite', { durability: 'strict' })
      transaction.objectStore(FILES).put(blob, asset.id)
      transaction.objectStore(RECORDS).put(asset)
      await finished(transaction)
    },
    async readBytes(id) {
      const transaction = database.transaction(FILES, 'readonly')
      return ((await done(transaction.objectStore(FILES).get(id))) as Blob | undefined) ?? null
    },
    async update(asset) {
      const transaction = database.transaction(RECORDS, 'readwrite')
      const store = transaction.objectStore(RECORDS)
      if ((await done(store.getKey(asset.id))) !== undefined) store.put(asset)
      await finished(transaction)
    },
    async remove(ids) {
      const transaction = database.transaction([RECORDS, FILES], 'readwrite')
      for (const id of ids) {
        transaction.objectStore(RECORDS).delete(id)
        transaction.objectStore(FILES).delete(id)
      }
      await finished(transaction)
    },
  }
}

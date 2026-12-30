import type { Asset } from './types.ts'

/**
 * Where the library keeps its files. One asset is a record and its bytes,
 * and they are written and removed together: a record never points at
 * missing bytes, and bytes never outlive their record.
 */
export interface LibraryBackend {
  /** False when the files last only as long as the tab (a private window, or storage switched off). */
  readonly durable: boolean
  /** Every record, in no particular order. */
  readAll(): Promise<Asset[]>
  /** Stores a record and its bytes as one step. Resolves only once both are safely written; on failure neither is. */
  write(asset: Asset, blob: Blob): Promise<void>
  readBytes(id: string): Promise<Blob | null>
  /** Replaces a record, leaving its bytes alone. Does nothing when it is not there. */
  update(asset: Asset): Promise<void>
  /** Removes records and their bytes as one step. */
  remove(ids: readonly string[]): Promise<void>
}

/**
 * A backend that lives in memory: for tests, for server rendering, and for a
 * browser whose storage is off, where files then last until the tab closes.
 */
export function memoryBackend(): LibraryBackend & {
  /** Makes the next write fail after it has started, as a full disk would. */
  failNextWrite(error?: Error): void
  size(): { records: number; files: number }
} {
  const records = new Map<string, Asset>()
  const files = new Map<string, Blob>()
  let failure: Error | null = null
  return {
    durable: false,
    async readAll() {
      return [...records.values()].map((record) => ({ ...record }))
    },
    async write(asset, blob) {
      if (failure) {
        const error = failure
        failure = null
        throw error
      }
      records.set(asset.id, { ...asset })
      files.set(asset.id, blob)
    },
    async readBytes(id) {
      return files.get(id) ?? null
    },
    async update(asset) {
      if (records.has(asset.id)) records.set(asset.id, { ...asset })
    },
    async remove(ids) {
      for (const id of ids) {
        records.delete(id)
        files.delete(id)
      }
    },
    failNextWrite(error = new Error('The disk is full')) {
      failure = error
    },
    size() {
      return { records: records.size, files: files.size }
    },
  }
}

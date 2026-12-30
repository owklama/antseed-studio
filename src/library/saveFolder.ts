import { downloadName } from './kinds.ts'
import type { Asset } from './types.ts'

/*
  The save folder: a folder on the person's own disk, picked once, that gets
  an ordinary copy of every file the library stores. The library in the
  browser stays the one the studio reads from; the folder is what survives
  cleared site data, another browser, or another port.

  Only browsers with the File System Access API can do this (Chrome, Edge and
  their relatives). The browser may ask again for leave to write after a
  restart; until it is given, copies wait and are written once it is.
*/

/** The part of a `FileSystemDirectoryHandle` the save folder uses. */
export interface FolderHandle {
  readonly name: string
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>
  }>
  queryPermission?(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
  isSameEntry?(other: FolderHandle): Promise<boolean>
}

/** Which file in the folder each asset was copied to, by asset id. */
export type Written = Record<string, string>

/** Whether an error is the browser refusing to write: leave was never given, or was taken back. */
export function isRefusal(cause: unknown): boolean {
  const name = (cause as { name?: unknown } | null)?.name
  return name === 'NotAllowedError' || name === 'SecurityError'
}

async function exists(folder: FolderHandle, name: string): Promise<boolean> {
  try {
    await folder.getFileHandle(name)
    return true
  } catch (cause) {
    if ((cause as { name?: unknown } | null)?.name === 'NotFoundError') return false
    // A folder where a file was looked for, or a name the system refuses: taken, as far as writing goes.
    if (isRefusal(cause)) throw cause
    return true
  }
}

/** `name`, or `name 2`, `name 3`… before its ending, whichever the folder and `taken` do not have yet. */
export async function freeName(folder: FolderHandle, wanted: string, taken: ReadonlySet<string>): Promise<string> {
  const dot = wanted.lastIndexOf('.')
  const [stem, ending] = dot > 0 ? [wanted.slice(0, dot), wanted.slice(dot)] : [wanted, '']
  for (let count = 1; ; count += 1) {
    const name = count === 1 ? wanted : `${stem} ${count}${ending}`
    // File systems that ignore case would treat "A.png" and "a.png" as one file.
    if (!taken.has(name.toLowerCase()) && !(await exists(folder, name))) return name
  }
}

export interface CopyOutcome {
  /** `written`, with the files copied in this pass added. */
  written: Written
  copied: number
  /** The browser refused to write: nothing more was tried. */
  refused: boolean
  /** Files that could not be copied for another reason, by name. They are tried again next time. */
  failed: string[]
}

/**
 * Copies every asset that has no copy yet into the folder. A file is never
 * overwritten and never removed: a name already there gets a number instead.
 */
export async function copyMissing(
  folder: FolderHandle,
  assets: readonly Asset[],
  written: Written,
  bytes: (id: string) => Promise<Blob | null>,
  onCopied?: (written: Written) => void | Promise<void>,
): Promise<CopyOutcome> {
  let next: Written = written
  const taken = new Set(Object.values(written).map((name) => name.toLowerCase()))
  const failed: string[] = []
  let copied = 0
  // Oldest first, so the plain name goes to the file that had it first.
  const missing = assets.filter((asset) => !(asset.id in written)).sort((a, b) => a.createdAt - b.createdAt)
  for (const asset of missing) {
    try {
      const blob = await bytes(asset.id)
      // Deleted from the library while waiting its turn.
      if (!blob) continue
      const name = await freeName(folder, downloadName(asset), taken)
      const file = await folder.getFileHandle(name, { create: true })
      const writer = await file.createWritable()
      await writer.write(blob)
      await writer.close()
      taken.add(name.toLowerCase())
      next = { ...next, [asset.id]: name }
      copied += 1
      await onCopied?.(next)
    } catch (cause) {
      if (isRefusal(cause)) return { written: next, copied, refused: true, failed }
      failed.push(asset.name)
    }
  }
  return { written: next, copied, refused: false, failed }
}

/** Drops the entries of files no longer in the library, so the list does not grow forever. */
export function pruneWritten(written: Written, assets: readonly Asset[]): Written {
  const ids = new Set(assets.map((asset) => asset.id))
  const kept = Object.entries(written).filter(([id]) => ids.has(id))
  return kept.length === Object.keys(written).length ? written : Object.fromEntries(kept)
}

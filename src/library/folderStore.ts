import { create } from 'zustand'
import { copyMissing, isRefusal, pruneWritten, type FolderHandle, type Written } from './saveFolder.ts'
import type { Asset } from './types.ts'
import { done, finished } from '../lib/idb.ts'

/** What the app shows of the save folder. */
export interface SaveFolderState {
  /** False in a browser that cannot write to a folder on disk: the control is then not shown. */
  supported: boolean
  /** The chosen folder's name, or null when none is chosen. */
  name: string | null
  /** 'ask' when the browser wants leave to write again (it may after a restart); copies wait until it is given. */
  access: 'granted' | 'ask' | null
  /** Files being copied right now. */
  busy: boolean
  /** The last thing that went wrong, in a line, or null. */
  problem: string | null
}

type Picker = (options?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<FolderHandle>

const picker = (): Picker | undefined => (globalThis as { showDirectoryPicker?: Picker }).showDirectoryPicker

const INITIAL: SaveFolderState = { supported: false, name: null, access: null, busy: false, problem: null }

export const useSaveFolder = create<SaveFolderState>()(() => INITIAL)

/*
  The folder's handle and the list of what was copied are kept in a small
  database of their own, apart from the library's, so the library's layout
  does not change. A handle can be stored in IndexedDB and nowhere else.
*/
const DB = 'antseed-studio-save-folder'
const KEPT = 'kept'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(KEPT)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The browser storage could not be opened'))
  })
}

async function readKept(): Promise<{ folder: FolderHandle; written: Written } | null> {
  const database = await openDb()
  try {
    const store = database.transaction(KEPT, 'readonly').objectStore(KEPT)
    const [folder, written] = await Promise.all([done(store.get('folder')), done(store.get('written'))])
    return folder ? { folder: folder as FolderHandle, written: (written as Written | undefined) ?? {} } : null
  } finally {
    database.close()
  }
}

async function keep(change: { folder?: FolderHandle | null; written?: Written }): Promise<void> {
  const database = await openDb()
  try {
    const transaction = database.transaction(KEPT, 'readwrite')
    const store = transaction.objectStore(KEPT)
    if (change.folder === null) store.clear()
    else if (change.folder) store.put(change.folder, 'folder')
    if (change.written && change.folder !== null) store.put(change.written, 'written')
    await finished(transaction)
  } finally {
    database.close()
  }
}

/** What the save folder needs from the library. */
export interface FolderSource {
  assets(): readonly Asset[]
  bytes(id: string): Promise<Blob | null>
}

let source: FolderSource | null = null
let folder: FolderHandle | null = null
let written: Written = {}
let pass: Promise<void> = Promise.resolve()

const reason = (cause: unknown) => (cause instanceof Error && cause.message ? cause.message : 'unknown error')

/** Copies what the folder is missing. Passes run one after another, so a file is never written twice. */
export function syncSaveFolder(): Promise<void> {
  pass = pass.then(() => alone(copyPass))
  return pass
}

type Locks = { request(name: string, work: () => Promise<void>): Promise<void> }

/** Runs `work` while no other tab is copying: two tabs on the same folder would each write the same file. */
function alone(work: () => Promise<void>): Promise<void> {
  const locks = (globalThis.navigator as { locks?: Locks } | undefined)?.locks
  return locks ? locks.request(DB, work) : work()
}

/** Takes in what another tab copied to the same folder since this tab last looked. */
async function learnWritten(into: FolderHandle): Promise<void> {
  const kept = await readKept().catch(() => null)
  if (!kept || folder !== into) return
  const same = kept.folder === into || ((await kept.folder.isSameEntry?.(into).catch(() => false)) ?? false)
  if (same && folder === into) written = { ...kept.written, ...written }
}

async function copyPass(): Promise<void> {
  const into = folder
  if (!into || !source || useSaveFolder.getState().access !== 'granted') return
  if (source.assets().some((asset) => !(asset.id in written))) await learnWritten(into)
  if (folder !== into) return
  const assets = source.assets()
  if (assets.every((asset) => asset.id in written)) return
  useSaveFolder.setState({ busy: true })
  try {
    const outcome = await copyMissing(into, assets, written, source.bytes, async (next) => {
      // Remembered file by file: a tab closed halfway does not copy the first half again.
      if (folder !== into) return
      written = next
      await keep({ written }).catch(() => {})
    })
    // The folder was changed or let go while this pass ran: its list is not this folder's.
    if (folder !== into) return
    written = pruneWritten(outcome.written, source.assets())
    await keep({ written }).catch(() => {})
    useSaveFolder.setState({
      access: outcome.refused ? 'ask' : 'granted',
      problem: outcome.failed.length > 0 ? `Could not be saved to the folder: ${outcome.failed.join(', ')}` : null,
    })
  } catch (cause) {
    useSaveFolder.setState({ problem: `The folder could not be written to (${reason(cause)}).` })
  } finally {
    useSaveFolder.setState({ busy: false })
  }
}

/** Finds the folder chosen on an earlier visit and starts copying to it. Called once, when the library opens. */
export async function startSaveFolder(from: FolderSource): Promise<void> {
  source = from
  const supported = picker() !== undefined && globalThis.indexedDB !== undefined
  useSaveFolder.setState({ ...INITIAL, supported })
  if (!supported) return
  try {
    const kept = await readKept()
    if (!kept) return
    folder = kept.folder
    written = kept.written
    const leave = (await folder.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
    useSaveFolder.setState({ name: folder.name, access: leave === 'granted' ? 'granted' : 'ask' })
    await syncSaveFolder()
  } catch {
    // Storage is off or the folder is gone: the control offers to choose one.
  }
}

/** Opens the browser's folder picker. Must be called from a click. Choosing nothing changes nothing. */
export async function chooseSaveFolder(): Promise<void> {
  const pick = picker()
  if (!pick) return
  let chosen: FolderHandle
  try {
    chosen = await pick({ id: 'antseed-studio', mode: 'readwrite', startIn: 'documents' })
  } catch (cause) {
    // Closed without choosing.
    if ((cause as { name?: unknown } | null)?.name === 'AbortError') return
    useSaveFolder.setState({ problem: `The folder could not be opened (${reason(cause)}).` })
    return
  }
  // The same folder picked again keeps its list, so nothing is copied a second time.
  const same = folder !== null && ((await chosen.isSameEntry?.(folder).catch(() => false)) ?? false)
  folder = chosen
  if (!same) written = {}
  useSaveFolder.setState({ name: chosen.name, access: 'granted', problem: null })
  await keep({ folder: chosen, written }).catch(() => {})
  await syncSaveFolder()
}

/** Asks the browser for leave to write to the chosen folder again. Must be called from a click. */
export async function allowSaveFolder(): Promise<void> {
  if (!folder) return
  try {
    const leave = (await folder.requestPermission?.({ mode: 'readwrite' })) ?? 'granted'
    useSaveFolder.setState({ access: leave === 'granted' ? 'granted' : 'ask', problem: null })
  } catch (cause) {
    if (!isRefusal(cause)) useSaveFolder.setState({ problem: `The folder could not be opened (${reason(cause)}).` })
    return
  }
  await syncSaveFolder()
}

/** Stops copying. The files already in the folder stay where they are. */
export async function forgetSaveFolder(): Promise<void> {
  folder = null
  written = {}
  useSaveFolder.setState({ name: null, access: null, busy: false, problem: null })
  await keep({ folder: null }).catch(() => {})
}

/** For tests: forget the folder and what the store shows. */
export function resetSaveFolderForTests(): void {
  source = null
  folder = null
  written = {}
  pass = Promise.resolve()
  useSaveFolder.setState(INITIAL)
}

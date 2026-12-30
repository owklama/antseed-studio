import { create } from 'zustand'
import { memoryBackend } from './backend.ts'
import { resetSaveFolderForTests, startSaveFolder, syncSaveFolder } from './folderStore.ts'
import { openIdbBackend } from './idbBackend.ts'
import { browserPeers, createLibrary, type AddOptions, type AddOutcome, type Library } from './library.ts'
import type { Asset, AssetFilter, AssetSort, NewAsset, Space } from './types.ts'

/** What the app shows of the library. Kept in step with it by `startLibrary`. */
export interface LibraryState {
  /** 'idle' until the library is first asked for; 'ready' once the stored files are listed. */
  status: 'idle' | 'loading' | 'ready'
  /** False when the files last only until the tab closes. */
  durable: boolean
  /** One plain line for the page when something about storage needs saying, or null. */
  notice: string | null
  /** Every file, in no particular order. Use `queryAssets` to filter and sort. */
  assets: readonly Asset[]
  space: Space | null
  /** Whether the browser promised to keep the files when room runs low. Null when unknown or not offered. */
  kept: boolean | null
}

export const MEMORY_ONLY_NOTICE =
  'This browser is not letting the studio store files (a private window does this). Files added now last until this tab closes.'

const INITIAL: LibraryState = { status: 'idle', durable: true, notice: null, assets: [], space: null, kept: null }

export const useLibrary = create<LibraryState>()(() => INITIAL)

let opening: Promise<Library> | null = null

/** The one library of this tab: IndexedDB where the browser allows it, memory where it does not. */
export function library(): Promise<Library> {
  opening ??= openIdbBackend()
    .then(
      (backend) => createLibrary({ backend, peers: browserPeers() }),
      // Files kept in memory are this tab's alone: there is nothing to tell another tab.
      () => createLibrary({ backend: memoryBackend() }),
    )
    .then(connectLibrary)
  return opening
}

/** Shows a library through `useLibrary` and returns it. Tests use this with a library of their own. */
export function connectLibrary(connected: Library): Library {
  opening = Promise.resolve(connected)
  useLibrary.setState({
    ...INITIAL,
    status: 'loading',
    durable: connected.durable,
    notice: connected.durable ? null : MEMORY_ONLY_NOTICE,
  })
  connected.onChange((assets) => {
    useLibrary.setState({ assets })
    void refreshSpace()
    // Every file stored is also copied to the save folder, when one is chosen.
    void syncSaveFolder()
  })
  void connected
    .load()
    .then((assets) => {
      useLibrary.setState({ status: 'ready', assets })
      // Files stored while the folder could not be written to are copied now.
      void startSaveFolder({ assets: () => connected.list(), bytes: (id) => connected.bytes(id) })
    })
    .catch((cause: unknown) =>
      useLibrary.setState({
        status: 'ready',
        notice: `The stored files could not be read (${cause instanceof Error ? cause.message : 'unknown error'}). Reload to try again.`,
      }),
    )
  void refreshSpace()
  void connected.filesKept().then((kept) => useLibrary.setState({ kept }))
  return connected
}

/** Opens the library if it is not open yet. Call from any page that shows or stores files. */
export function startLibrary(): void {
  void library()
}

async function refreshSpace(): Promise<void> {
  const space = await (await library()).space()
  useLibrary.setState({ space })
}

/*
  The library as plain functions, for code outside React (the editor's store,
  the pages' job runners). Each opens the library on first use.
*/

/** Stores a file; resolves once it is safely written. See `Library.add`. */
export async function addAsset(input: NewAsset): Promise<Asset> {
  return (await library()).add(input)
}

export async function addAssetWithOutcome(input: NewAsset, options?: AddOptions): Promise<AddOutcome> {
  return (await library()).addWithOutcome(input, options)
}

export async function listAssets(filter?: AssetFilter, sort?: AssetSort): Promise<Asset[]> {
  const opened = await library()
  await opened.load()
  return opened.list(filter, sort)
}

export async function getAsset(id: string): Promise<Asset | null> {
  const opened = await library()
  await opened.load()
  return opened.get(id)
}

export async function assetBytes(id: string): Promise<Blob | null> {
  return (await library()).bytes(id)
}

export async function assetUrl(id: string): Promise<string | null> {
  return (await library()).urlFor(id)
}

export async function renameAsset(id: string, name: string): Promise<Asset> {
  return (await library()).rename(id, name)
}

export async function removeAssets(ids: string | readonly string[]): Promise<void> {
  return (await library()).remove(ids)
}

export async function onAssetsChange(listener: (assets: readonly Asset[]) => void): Promise<() => void> {
  return (await library()).onChange(listener)
}

/** Asks the browser to keep the files, and records its answer for the page. */
export async function keepMyFiles(): Promise<boolean | null> {
  const kept = await (await library()).keepFiles()
  useLibrary.setState({ kept })
  return kept
}

/*
  Whether a file is in use by something open (a clip on the editor's timeline,
  a first frame waiting on the Video page). The library cannot know, so the
  app tells it: each part that holds a file registers a check.
*/
const inUseChecks = new Set<(id: string) => boolean>()

/** Registers a check and returns the way to take it back. */
export function provideInUse(check: (id: string) => boolean): () => void {
  inUseChecks.add(check)
  return () => {
    inUseChecks.delete(check)
  }
}

export function inUse(id: string): boolean {
  for (const check of inUseChecks) if (check(id)) return true
  return false
}

/** For tests: forget the open library and what the store shows. */
export function resetLibraryForTests(): void {
  opening = null
  inUseChecks.clear()
  resetSaveFolderForTests()
  useLibrary.setState(INITIAL)
}

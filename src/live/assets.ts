/**
 * The editor's side of the asset library (src/library): the one place files
 * live. The live store reaches it only through `AssetPort`, so it runs in
 * tests with a plain stand-in; the real port is made in browserDeps.ts.
 */
import type { NewAsset } from '../library'
import { getTool } from '../studio/catalog'
import type { EditLayer } from '../studio/types'

export interface AssetPort {
  /** Stores a file. Resolves only once it is safely written, so a paid result's job may be forgotten after this. */
  add(input: NewAsset): Promise<{ id: string }>
  /** A playable address for a stored file, or null when the file is not there. The library owns the address and takes it back when the file is deleted. */
  url(id: string): Promise<string | null>
  /** A stored file's bytes, or null when the file is not there. Left out, an edit is always cut from the original. */
  bytes?(id: string): Promise<Blob | null>
  /** Lets the Assets page ask whether the editor has a file open or on its timeline. Returns the way to take the check back. */
  provideInUse(check: (id: string) => boolean): () => void
  /** Calls `listener` with the ids of every stored file after each change. Resolves to the unsubscribe. */
  watch?(listener: (ids: ReadonlySet<string>) => void): Promise<() => void>
}

function baseName(fileName: string): string {
  const trimmed = fileName.trim().replace(/\.[A-Za-z0-9]{1,5}$/, '')
  return trimmed === '' ? 'Video' : trimmed
}

/**
 * A delivered edit as the library stores it: the file, a name a person can
 * find ("holiday - Relight.mp4"), and how it was made. `layer` is the edit's
 * strip; its `live.priceUsdc` is the exact price that was charged.
 */
export function editAsset(
  layer: EditLayer,
  sourceName: string,
  blob: Blob,
  more: { madeFrom: string | null; width?: number; height?: number } = { madeFrom: null },
): NewAsset {
  const tool = getTool(layer.kind).label
  const sized = more.width && more.height ? { width: more.width, height: more.height } : {}
  return {
    origin: 'edited',
    kind: 'video',
    blob,
    name: `${baseName(sourceName)} - ${tool}.mp4`,
    meta: {
      prompt: layer.prompt.trim() === '' ? null : layer.prompt,
      model: layer.modelName,
      seller: layer.sellerName,
      priceUsdc: layer.live?.priceUsdc ?? null,
      madeWith: tool,
      madeFrom: more.madeFrom,
      duration: layer.fullEnd - layer.fullStart,
      ...sized,
    },
  }
}

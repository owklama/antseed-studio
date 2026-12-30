import { usePage } from '../../app/page.ts'
import { assetBytes, assetUrl, downloadName, inUse, useHandoff, type Asset } from '../../library/index.ts'
import { openClipFile } from '../../studio/openClip.ts'
import { saveAs } from '../../lib/download.ts'

/**
 * What the page asks the rest of the app to do with a file. Each has a
 * default below, so the page works on its own; the app passes its own where a
 * page wants the file handed over differently.
 */
export interface AssetActions {
  /** A video: open it in the editing room. May return a line to show when it could not be opened. */
  onOpenInEditor: (asset: Asset) => void | Promise<string | null | void>
  /** A picture: take it to the Video page as the first frame. */
  onAnimate: (asset: Asset) => void | Promise<string | null | void>
  /** A picture: take it to the Image page to work from. */
  onUseInImagePage: (asset: Asset) => void | Promise<string | null | void>
  /** Whether something open (a project in the editing room, a page waiting on it) still uses the file. */
  inUse: (id: string) => boolean
}

/** Opens the stored video in the editing room as its clip, then shows the room. */
async function openInEditor(asset: Asset): Promise<string | null> {
  const blob = await assetBytes(asset.id)
  if (!blob) return 'That file is no longer in the library.'
  usePage.getState().goTo('edit')
  return openClipFile(new File([blob], asset.name, { type: asset.mime, lastModified: asset.createdAt }))
}

/** Leaves the picture for the Video page to take as its first frame, and shows that page. */
function animate(asset: Asset): void {
  useHandoff.getState().give({ to: 'video-first-frame', assetId: asset.id })
  usePage.getState().goTo('video')
}

/** Leaves the picture for the Image page to take, and shows that page. */
function useInImagePage(asset: Asset): void {
  useHandoff.getState().give({ to: 'image-source', assetId: asset.id })
  usePage.getState().goTo('image')
}

export const DEFAULT_ACTIONS: AssetActions = {
  onOpenInEditor: openInEditor,
  onAnimate: animate,
  onUseInImagePage: useInImagePage,
  inUse,
}

/** Saves one file to the device through the browser's own download. */
export async function downloadAsset(asset: Asset): Promise<void> {
  const url = await assetUrl(asset.id)
  if (!url) return
  saveAs(url, downloadName(asset))
}

/** Saves several, one after another with a breath between, so the browser does not drop any. */
export async function downloadAssets(assets: readonly Asset[]): Promise<void> {
  for (const [index, asset] of assets.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, 250))
    await downloadAsset(asset)
  }
}

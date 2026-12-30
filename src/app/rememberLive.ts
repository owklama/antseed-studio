import { useCreate } from '../create'
import { assetBytes, downloadName, getAsset } from '../library'
import { startKeepingCuts } from '../studio/keptCuts'
import { openClipFile } from '../studio/openClip'
import { useStudio } from '../studio/store'
import { startRemembering, type Remembering } from './remember'

let remembering: Remembering | null = null

/** Start remembering the composers and the open video in this browser (see `remember.ts`). Called once, before the app is drawn. */
export function rememberWorkspace(): void {
  if (remembering) return
  // The cuts made in each video are kept with it (see `keptCuts.ts`).
  startKeepingCuts({ store: window.localStorage, studio: useStudio })
  remembering = startRemembering({
    store: window.localStorage,
    create: useCreate,
    studio: useStudio,
    file: async (assetId) => {
      const asset = await getAsset(assetId)
      const blob = asset ? await assetBytes(assetId) : null
      return asset && blob ? { blob, name: downloadName(asset) } : null
    },
    openClip: openClipFile,
  })
}

/** Put the composers' files back, once. For the Image and Video pages. */
export const restoreComposerFiles = (): void => void remembering?.restoreFiles()
/** Open the video that was open before the reload, once. For the editing room. */
export const restoreStudioClip = (): void => void remembering?.restoreStudioClip()

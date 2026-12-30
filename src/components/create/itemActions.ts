import { create as createStore } from 'zustand'
import { usePage, type Page } from '../../app/page'
import { useCreate, videoModes, type Entry } from '../../create'
import { assetBytes, assetUrl, downloadName, inUse, useHandoff, type Asset, type SourceMode } from '../../library'
import { openClipFile } from '../../studio/openClip'
import { saveAs } from '../../lib/download'

const create = () => useCreate.getState()
const goTo = (page: Page) => usePage.getState().goTo(page)

/**
 * The file a Delete was pressed on, while the question "Delete this file?" is
 * open. Nothing is deleted by the press itself: only the answer does it.
 */
interface DeleteAsk {
  /** What the question names. */
  asking: { name: string } | null
  /** What a yes does. */
  doIt: (() => void) | null
  /** Where the focus was when the question opened, to give it back when it closes. */
  opener: HTMLElement | null
  ask: (what: { name: string }, doIt: () => void) => void
  answer: (yes: boolean) => void
}

export const useDeleteAsk = createStore<DeleteAsk>()((set, get) => ({
  asking: null,
  doIt: null,
  opener: null,
  ask: (what, doIt) => set({ asking: what, doIt, opener: typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null }),
  answer: (yes) => {
    const { doIt, opener } = get()
    set({ asking: null, doIt: null, opener: null })
    if (yes) doIt?.()
    // The question leaves the page with its answer, so the browser has nothing to hand the focus back from.
    if (opener && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => (opener.isConnected ? opener.focus() : undefined))
  },
}))

/** Save a library file to the user's disk, under its own name. */
async function download(asset: Asset): Promise<void> {
  const href = await assetUrl(asset.id)
  if (!href) return
  saveAs(href, downloadName(asset))
}

/** What can be done with a finished result. Shared by the tile and the large preview, so both always offer the same. */
export function assetActions(asset: Asset) {
  const { id } = asset
  return {
    open: () => create().openPreview(id),
    download: () => void download(asset),
    /** Put its prompt, model and settings back in the composer of its own page. */
    reuse: async () => {
      const kind = await create().reuse(id)
      if (kind) goTo(kind)
    },
    /** Make this picture the first frame of a new video: handed to the Video page, which picks a model that takes one. */
    animate: () => {
      useHandoff.getState().give({ to: 'video-first-frame', assetId: id })
      create().openPreview(null)
      goTo('video')
    },
    /** Take this picture to the Image page as one to work from, on a model that takes one. */
    rework: () => {
      useHandoff.getState().give({ to: 'image-source', assetId: id })
      create().openPreview(null)
      goTo('image')
    },
    /** Take this video to the Video page as the one to edit, extend, lip sync or upscale. */
    toVideo: (mode: SourceMode) => {
      useHandoff.getState().give({ to: 'video-source', assetId: id, mode })
      create().openPreview(null)
      goTo('video')
    },
    /** Open this video in the editing room, as if its file had been dropped there. */
    edit: async () => {
      const blob = await assetBytes(id)
      if (!blob) return
      create().openPreview(null)
      goTo('edit')
      await openClipFile(new File([blob], downloadName(asset), { type: blob.type || 'video/mp4' }))
    },
    /** Asks first: the file is kept nowhere else, so a delete cannot be taken back. */
    remove: () => {
      if (inUse(id)) {
        // It cannot be deleted while a frame or the timeline holds it. The reason is said on the page, so the preview steps out of its way.
        create().openPreview(null)
        void create().remove(id)
        return
      }
      useDeleteAsk.getState().ask(asset, () => void create().remove(id))
    },
  }
}

/** The modes a video result can be sent to the Video page in, with the words for each. In the page's order. */
export const SOURCE_ACTIONS: readonly { mode: SourceMode; label: string; hint: string }[] = [
  { mode: 'edit', label: 'Edit', hint: 'Edit: describe a change to this video' },
  { mode: 'extend', label: 'Extend', hint: 'Extend: continue this video' },
  { mode: 'lipsync', label: 'Lip sync', hint: 'Lip sync: make this video follow a sound file' },
  { mode: 'upscale', label: 'Upscale', hint: 'Upscale: enlarge this video' },
]

/** The source actions some seller has a model for right now. Before the offers are read, none. */
export function useSourceActions(): typeof SOURCE_ACTIONS {
  const available = useCreate((s) => videoModes(s.catalog.video, s.showAdult).join(','))
  return SOURCE_ACTIONS.filter((action) => available.split(',').includes(action.mode))
}

/** What can be done with something that is not a file in the library: a job that is held, failed, or made but unsaved. */
export function entryActions(entry: Entry) {
  const { id } = entry
  return {
    /** Put its prompt and settings back in the composer. */
    retry: () => {
      const kind = create().retry(id)
      if (kind) goTo(kind)
    },
    /** Stop waiting for a video being made. The job is kept, to resume or give up. */
    pause: () => create().pauseVideo(id),
    resume: () => void create().resumeVideo(id),
    forget: () => create().forgetVideo(id),
    saveAgain: () => void create().saveAgain(id),
    /** A result that was made and could not be saved is in this tab's memory only: letting it go deletes it, so that asks first. */
    dismiss: () => {
      if (entry.status === 'unsaved' && entry.file) useDeleteAsk.getState().ask({ name: entry.file.name }, () => create().dismiss(id))
      else create().dismiss(id)
    },
  }
}

/**
 * Take the file another page handed to this one, if there is one waiting for
 * it. A first frame goes to the Video composer, onto a model that takes one;
 * a video to work on goes there in the mode it was sent for.
 * A picture to work from goes to the Image composer as a reference, on a model
 * that takes one; when no seller's model does, it lends its prompt and model
 * instead. Resolves to whether something was taken
 * and used; a hand-off meant for another page is left where it is.
 */
export async function receiveHandoff(kind: 'image' | 'video'): Promise<boolean> {
  if (kind === 'image') {
    const taken = useHandoff.getState().take('image-source')
    return taken === null ? false : create().workFromAsset(taken.assetId)
  }
  const frame = useHandoff.getState().take('video-first-frame')
  if (frame !== null) return create().useAsFirstFrame(frame.assetId)
  const source = useHandoff.getState().take('video-source')
  return source === null ? false : create().useAsSource(source.assetId, source.mode ?? 'edit')
}

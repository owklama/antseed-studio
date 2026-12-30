/** The browser's side of `CreateDeps`: object URLs, ids, the page's own notes, and the app's wallet and funding windows. Not used in tests. */
import { useUi } from '../app/ui'
import { describeInBrowser } from '../library'
import { useLive } from '../live'
import type { KeyValueStore } from '../network/buyerKey'
import { openNotes } from './notes'
import { publicBackend } from './publicBackend'
import type { CreateDeps } from './store'
import { newId as randomId } from '../lib/id'

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('unreadable')))
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(blob)
  })
}

/** `localStorage`, or null where the browser keeps it from the page (a private window can). */
function localStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Everything the store needs in a real page. It starts on the public, read-only backend: nothing can be bought until `attachLive`. */
export function browserDeps(): CreateDeps {
  const store = localStore()
  return {
    backend: publicBackend({ store }),
    notes: openNotes(),
    now: () => Date.now(),
    newId: () => randomId('item'),
    url: { create: (blob) => URL.createObjectURL(blob), revoke: (address) => URL.revokeObjectURL(address) },
    describe: describeInBrowser,
    toDataUrl,
    // The video toolkit is large and only needed once a video or a sound file is attached, so it loads then.
    readClip: async (blob) => (await import('./media')).readClip(blob),
    readSound: async (blob) => (await import('./media')).readSound(blob),
    async restoreSound(result, original) {
      const { restoreSound } = await import('../media/sound')
      const outcome = await restoreSound(result, original)
      return outcome.kind === 'added' ? outcome.file : null
    },
    live: () => {
      const { blocker, blockerText } = useLive.getState()
      return { blocker, blockerText }
    },
    prefs: store,
    ask: { connect: () => useUi.getState().requestConnect(), fund: (shortBy) => useUi.getState().openFunding(shortBy) },
  }
}

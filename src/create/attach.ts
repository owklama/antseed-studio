/**
 * Going live and coming back. App-level glue calls `attachLive(deps)` once
 * the buyer's client is open and `detachLive()` when it is gone; this file
 * makes both safe to call at any time and any number of times.
 *
 * - The first `attachLive` builds one live backend and swaps the pages onto
 *   it. Calling it again only replaces what that backend talks to (a new
 *   client after a reconnect, a fresh reading of the deposit) and reads the
 *   account again: the offers are not re-read and nothing on the page resets.
 * - `detachLive` returns the pages to the public, read-only backend: real
 *   offers and prices, nothing that can be bought. Never to made-up results.
 * - A video being made survives both: its job is remembered in `deps.store`
 *   (the same `localStorage` the public backend reads), so on detach it is
 *   shown as waiting for the wallet, and on the next attach it is picked up.
 */
import type { StoreApi } from 'zustand/vanilla'
import type { GenerationBackend } from './backend'
import { liveBackend, type LiveBackendDeps } from './liveBackend'
import type { CreateState } from './store'

export interface Attach {
  attachLive(deps: LiveBackendDeps): Promise<void>
  detachLive(): Promise<void>
}

export const DETACHED = 'the wallet was disconnected'

/** `store` is asked for lazily, so making this does not make the store. `detached` is the backend to return to. */
export function createAttach(store: () => StoreApi<CreateState>, detached: () => GenerationBackend): Attach {
  let current: LiveBackendDeps | null = null
  let attached: GenerationBackend | null = null
  /** What is attached right now. A request that outlives a detach fails here, before anything is sent. */
  const need = (): LiveBackendDeps => {
    if (!current) throw new Error(DETACHED)
    return current
  }

  return {
    async attachLive(deps) {
      current = deps
      if (attached) return store().getState().readAccount()
      attached = liveBackend({
        sellers: () => need().sellers(),
        connect: (seller) => need().connect(seller),
        account: () => need().account(),
        store: {
          getItem: (key) => need().store.getItem(key),
          setItem: (key, value) => need().store.setItem(key, value),
          removeItem: (key) => need().store.removeItem(key),
        },
        signatures: () => need().signatures?.() ?? null,
        browserPath: () => need().browserPath?.() ?? true,
        ...(deps.now ? { now: deps.now } : {}),
        ...(deps.sleep ? { sleep: deps.sleep } : {}),
        ...(deps.fetchLink ? { fetchLink: deps.fetchLink } : {}),
      })
      await store().getState().useBackend(attached)
    },
    async detachLive() {
      if (!attached) return
      // The backend goes first, so nothing new starts on a buyer that is leaving.
      attached = null
      const leaving = store().getState().useBackend(detached())
      current = null
      await leaving
    },
  }
}

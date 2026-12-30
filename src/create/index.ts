/**
 * The store the Image and Video pages use, and everything a component or the
 * app's glue needs from `src/create`.
 *
 *   import { useCreate } from '../../create'
 *   const entries = useCreate((s) => s.entries)
 *   useCreate.getState().press('image')
 *
 * Going live is two calls, made by app-level glue (see `attach.ts`):
 *
 *   attachLive({ sellers, connect, account, store: localStorage })   // once the buyer's client is open
 *   detachLive()                                                     // when it is gone
 *
 * Until `attachLive`, the pages show the relay's real offers and prices, the
 * example prompts and the library, and the button offers to connect a wallet.
 * Finished results are files in the shared asset library (`src/library`).
 *
 * The store is made on first use and does nothing until `start()` is called
 * (the pages do that when they first show), so importing this in a test is harmless.
 */
import { useSyncExternalStore } from 'react'
import type { StoreApi } from 'zustand/vanilla'
import { createAttach } from './attach'
import type { GenerationBackend } from './backend'
import { browserDeps } from './browser'
import { createCreateStore, type CreateState } from './store'

let store: StoreApi<CreateState> | null = null
/** The public, read-only backend the store starts on, and returns to on `detachLive`. */
let detached: GenerationBackend | null = null

function createStoreOnce(): StoreApi<CreateState> {
  if (!store) {
    const deps = browserDeps()
    detached = deps.backend
    store = createCreateStore(deps)
  }
  return store
}

/** The hook, with `getState`, `setState` and `subscribe` on it. It reads the current state on the server too, so a page renders to markup as it stands. */
export const useCreate = Object.assign(
  <T,>(selector: (state: CreateState) => T): T => {
    const api = createStoreOnce()
    return useSyncExternalStore(
      api.subscribe,
      () => selector(api.getState()),
      () => selector(api.getState()),
    )
  },
  {
    getState: (): CreateState => createStoreOnce().getState(),
    setState: (partial: Partial<CreateState>): void => createStoreOnce().setState(partial),
    subscribe: (listener: (state: CreateState, previous: CreateState) => void): (() => void) => createStoreOnce().subscribe(listener),
  },
)

const attach = createAttach(createStoreOnce, () => {
  createStoreOnce()
  return detached as GenerationBackend
})

/**
 * Let the pages buy: hand them the open buyer. Safe to call again whenever
 * anything in `deps` changed (a new client, a new reading of the deposit).
 * Resolves once the pages have read the account through it.
 */
export const attachLive = attach.attachLive
/** Take the buyer away. The pages go back to "not connected": real offers, no buying. A video being made is kept and picked up on the next attach. */
export const detachLive = attach.detachLive

export type { Attach } from './attach'
export type { AccountFacts, GenerationBackend, ImageOutcome, VideoPending, WaitHooks } from './backend'
export { liveBackend, type LiveBackendDeps } from './liveBackend'
export { publicBackend, type PublicBackendDeps } from './publicBackend'
export { memoryNotes, openNotes, type CreateKind, type CreateNotes, type JobNote, type ResultSettings } from './notes'
export { createCreateStore, resultName, type CreateDeps, type CreateState, type Entry, type Progress } from './store'
export * from './compose'
export { EXAMPLE_PROMPTS } from './examples'
export { FORMULA, placeAction, plainPrompt, promptParts, type FormulaPlace, type FormulaStep, type PromptPart } from './formula'

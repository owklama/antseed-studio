/**
 * The live store the app uses, and everything a region needs from src/live.
 *
 *   import { useLive } from '../../live'
 *   const mode = useLive((s) => s.mode)
 *   useLive.getState().startEdit(request, quote.total)
 *
 * The store is made on first use and does nothing until `start()` is called
 * (src/main.tsx does that), so importing this file in a test is harmless.
 */
import type { Eip1193Provider } from 'ethers'
import { useStore } from 'zustand'
import { browserDeps } from './browserDeps.ts'
import { createLiveStore, type LiveClient, type LiveDeps, type LiveState, type LiveStore } from './store.ts'

let deps: LiveDeps | null = null
let store: LiveStore | null = null

/**
 * For the browser tests only (`e2e/app.ts`): a test may put a function on the
 * page before it loads, to stand in for the wallet, the chain and the buyer.
 * Only a development server looks for it. A built site has none of this, so
 * nothing there can answer in a seller's place.
 */
function withStandIns(real: LiveDeps): LiveDeps {
  if (!import.meta.env.DEV) return real
  const standIns = (globalThis as { __antseedStandIns?: (real: LiveDeps) => LiveDeps }).__antseedStandIns
  return typeof standIns === 'function' ? standIns(real) : real
}

function liveStore(): LiveStore {
  store ??= createLiveStore(() => (deps ??= withStandIns(browserDeps())))
  return store
}

/**
 * The open buyer, for app code that buys over the same buyer as the editor
 * (the create pages), or null unless `useLive`'s `client` is `'open'`. Ask
 * again each time instead of keeping it: the buyer closes and reopens with
 * the wallet. Use `sellers()` and `connect(seller)`; `close()` does nothing
 * here, because the editor owns the buyer.
 */
export function liveClient(): LiveClient | null {
  return liveStore().buyerClient()
}

/**
 * The connected wallet's provider, for a page that asks the wallet to confirm
 * a transaction of its own (the MCP page funds an agent's deposit). Throws
 * when no wallet is connected.
 */
export function walletProvider(): Promise<Eip1193Provider> {
  liveStore()
  return (deps ??= withStandIns(browserDeps())).wallet.provider()
}

/** The hook, with the usual `getState`, `setState` and `subscribe` of a zustand store on it. */
export const useLive = Object.assign(<T>(selector: (state: LiveState) => T): T => useStore(liveStore(), selector), {
  getState: (): LiveState => liveStore().getState(),
  setState: (partial: Partial<LiveState>): void => liveStore().setState(partial),
  subscribe: (listener: (state: LiveState, previous: LiveState) => void): (() => void) => liveStore().subscribe(listener),
})

// The store holds the buyer, which only one page can have at a time. A hot swap of this module would leave the old
// store holding it and a new one locked out, so let go of it and reload the page instead.
if (import.meta.hot) {
  import.meta.hot.dispose(() => store?.getState().shutdown())
  import.meta.hot.accept(() => window.location.reload())
}

export type { LiveAction, LiveBuyer, LiveClient, LiveDeps, LiveJob, LiveLogLine, LiveNetwork, LiveState, LiveStore, LiveWallet, PayFrom, StartRefusal, StartResult, ToolState } from './store.ts'
export type { AssetPort } from './assets.ts'
export { LIVE_JOB_KEYS, createLiveStore } from './store.ts'
export type { LiveBlocker, LiveMode } from './mode.ts'
export type { LiveOffer, LiveRate } from './offers.ts'
export { priceWithExact } from '../network/usdc.ts'
export { NO_OFFERS } from './offers.ts'
export type { LiveQuote, LiveQuoteResult, LiveRefusal, LiveRefusalReason } from './quote.ts'
export { LIVE_TOOLS, buildPrompt, needsReference } from './tools.ts'
export { MAX_EDIT_USDC } from '../network/config.ts'
export { MAX_LIVE_SECONDS, MAX_EDIT_PROMPT_CHARACTERS, MIN_LIVE_SECONDS } from './limits.ts'
export * from './selectors.ts'

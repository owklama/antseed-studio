import { attachLive, detachLive } from '../create'
import { liveClient, useLive } from '../live'
import type { LiveState } from '../live'

/**
 * What the create pages are told about the buyer: whether there is one to buy
 * with, and what its deposit has free. `null` free means "not read yet" or
 * "no wallet": the pages then show prices and sell nothing.
 */
export interface BuyerFacts {
  attached: boolean
  free: bigint | null
  reachable: boolean
}

/** The buyer the create pages may use, as the live store has it right now. */
export function buyerFacts(live: Pick<LiveState, 'mode' | 'client' | 'buyer' | 'network'>): BuyerFacts {
  const attached = live.mode === 'live' && live.client === 'open'
  return {
    attached,
    free: attached ? live.buyer.free : null,
    reachable: live.network.status === 'ready',
  }
}

/** True when the pages need telling: the buyer came or went, or what it can spend changed. */
export function factsChanged(a: BuyerFacts, b: BuyerFacts): boolean {
  return a.attached !== b.attached || a.free !== b.free || a.reachable !== b.reachable
}

interface WireDeps {
  attach: typeof attachLive
  detach: typeof detachLive
  client: typeof liveClient
  live: Pick<typeof useLive, 'getState' | 'subscribe'>
  store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
}

/**
 * Lets the Image and Video pages buy over the editor's one buyer. The editor
 * owns the buyer; this only hands the pages a way to list sellers and connect,
 * and keeps them told of the free deposit. Returns a function that stops it.
 */
export function wireCreatePages(deps: WireDeps): () => void {
  let told: BuyerFacts = { attached: false, free: null, reachable: false }

  const sync = (state: LiveState) => {
    const facts = buyerFacts(state)
    if (!factsChanged(told, facts)) return
    const was = told
    told = facts
    if (!facts.attached) {
      if (was.attached) void deps.detach().catch(() => {})
      return
    }
    void deps
      .attach({
        // Asked for afresh each time: the buyer closes and reopens with the wallet.
        sellers: () => need(deps.client()).sellers(),
        connect: (seller) => need(deps.client()).connect(seller),
        account: () => {
          // The pages ask after each picture or video they paid for: the deposit is read from Base again, and the new figure reaches them (and the top bar) when it is in.
          deps.live.getState().reread()
          const now = buyerFacts(deps.live.getState())
          return { networkReachable: now.reachable, freeDepositUsdc: now.free }
        },
        store: deps.store,
        // The buyer's own count of what it signed for payment: lets a request that was lost before any payment be sent once more.
        signatures: () => deps.client()?.paymentSignatures?.() ?? null,
        // Paid through the Antseed app, an answer is an ordinary download and no longer has to fit one browser frame.
        browserPath: () => deps.live.getState().payFrom !== 'app',
      })
      .catch(() => {})
  }

  sync(deps.live.getState())
  return deps.live.subscribe(sync)
}

function need<T>(client: T | null): T {
  if (client === null) throw new Error('The wallet is not connected to the network right now.')
  return client
}

/** Starts the wiring with the app's real stores. Called once from main.tsx. */
export function startWiring(): () => void {
  return wireCreatePages({ attach: attachLive, detach: detachLive, client: liveClient, live: useLive, store: window.localStorage })
}

/** Demo or live, and the one thing in the way. Pure. */
import { BASE } from '../network/config.ts'

export type LiveMode = 'demo' | 'live'

/**
 * Why the studio is not live.
 * - `no-wallet`: no wallet is connected.
 * - `wrong-network`: the wallet is connected to a chain other than Base.
 * - `starting`: the wallet is fine; the buyer or the seller list is still loading.
 * - `other-tab`: another tab of this browser holds the buyer. Only one can.
 * - `relay-unreachable`: the relay did not answer, so no seller can be found.
 * - `client-error`: the buyer could not be opened for another reason (`blockerText` has it).
 */
export type LiveBlocker = 'no-wallet' | 'wrong-network' | 'starting' | 'other-tab' | 'relay-unreachable' | 'client-error'

export type ClientStatus = 'closed' | 'opening' | 'open' | 'other-tab' | 'error'

export interface ModeFacts {
  walletConnected: boolean
  chainId: number | null
  client: ClientStatus
  /** The buyer client's own error, when `client` is `error`. */
  clientError: string | null
  /** True once the relay has answered with a seller list at least once. */
  sellersKnown: boolean
  /** The relay's last error, or null. */
  networkError: string | null
}

export interface ModeResult {
  mode: LiveMode
  blocker: LiveBlocker | null
  /** One plain line for `blocker`, or null in live mode. */
  blockerText: string | null
}

const blocked = (blocker: LiveBlocker, blockerText: string): ModeResult => ({ mode: 'demo', blocker, blockerText })

/** Live needs all three: a connected wallet, on Base, and the buyer open with a seller list. */
export function liveMode(facts: ModeFacts): ModeResult {
  if (!facts.walletConnected) return blocked('no-wallet', 'Connect a wallet to make real edits.')
  if (facts.chainId !== BASE.chainId) return blocked('wrong-network', 'Switch the wallet to Base.')
  if (facts.client === 'other-tab') return blocked('other-tab', 'The studio is open in another tab. Close that tab, then reload this one.')
  if (facts.client === 'error') return blocked('client-error', facts.clientError ?? 'The connection to the network could not be opened.')
  if (facts.client !== 'open') return blocked('starting', 'Connecting to the network…')
  if (!facts.sellersKnown) {
    return facts.networkError ? blocked('relay-unreachable', facts.networkError) : blocked('starting', 'Looking for sellers…')
  }
  return { mode: 'live', blocker: null, blockerText: null }
}

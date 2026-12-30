import type { LiveBlocker, LiveMode, LiveNetwork, ToolState } from '../../live'

export interface TileGate {
  /** True when pressing the tile must not open the composer. */
  closed: boolean
  /** Why, as one plain line. Null when the tile opens. */
  reason: string | null
}

const OPEN: TileGate = { closed: false, reason: null }

export interface TileFacts {
  /** True in live mode. */
  live: boolean
  /** True when the tool is one the network can run at all. */
  wired: boolean
  /** The live store's word on the tool. */
  tool: ToolState | undefined
}

/**
 * Whether a tool's tile opens its composer. A tool the network cannot run
 * never opens, in any mode: nothing the user does would let it generate. A
 * tool the network can run stays open while only the wallet is in the way,
 * because its composer is where the wallet gets connected; once live, it
 * closes when no seller offers it.
 */
export function tileGate(facts: TileFacts): TileGate {
  if (!facts.wired) return { closed: true, reason: facts.tool?.reason ?? 'This tool is not connected to the network yet.' }
  if (facts.live && facts.tool && !facts.tool.available) {
    return { closed: true, reason: facts.tool.reason ?? 'No seller is offering this right now. Check again in a minute.' }
  }
  return OPEN
}

export interface NetworkNotice {
  text: string
  tone: 'note' | 'problem'
  /** True when asking the network again may fix it. */
  retry: boolean
}

export interface NetworkFacts {
  mode: LiveMode
  blocker: LiveBlocker | null
  blockerText: string | null
  network: Pick<LiveNetwork, 'status' | 'error'>
}

/**
 * The one line above the tools while the network is loading or out of reach,
 * so that state is said once and not on every tile. Null when there is
 * nothing to say: no wallet and the wrong network are dealt with by the
 * composer's button.
 */
export function networkNotice(facts: NetworkFacts): NetworkNotice | null {
  switch (facts.blocker) {
    case 'starting':
      return { text: facts.blockerText ?? 'Connecting to the network…', tone: 'note', retry: false }
    case 'relay-unreachable':
      return {
        text: `The network could not be reached, so no seller is listed.${reasonSentence(facts.blockerText)} Check your connection, then check again.`,
        tone: 'problem',
        retry: true,
      }
    case 'client-error':
      return { text: facts.blockerText ?? 'The connection to the network could not be opened.', tone: 'problem', retry: true }
    case 'other-tab':
      return { text: facts.blockerText ?? 'The studio is open in another tab. Close that tab, then reload this one.', tone: 'problem', retry: false }
    default:
      break
  }
  if (facts.mode === 'live' && facts.network.status === 'error') {
    return {
      text: `The seller list could not be refreshed, so prices may be out of date.${reasonSentence(facts.network.error)}`,
      tone: 'problem',
      retry: true,
    }
  }
  return null
}

/** The failure's own words as a sentence of their own, or nothing when there are none. */
function reasonSentence(reason: string | null): string {
  const text = reason?.trim() ?? ''
  if (text === '') return ''
  return ` The error was: ${/[.!?…]$/.test(text) ? text : `${text}.`}`
}

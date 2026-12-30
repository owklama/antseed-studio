/**
 * The rows of the connect window, worked out from the wallet connectors wagmi
 * holds. Pure, so every list is tested without a wallet or a browser.
 *
 * Two kinds of connector arrive together: wallets the browser announced itself
 * (EIP-6963: each has its own name and icon), and the ones the wallet
 * configuration lists (src/live/wagmi.ts), which carry RainbowKit's details.
 */

/** What this file reads of a connector. wagmi's `Connector` fits it. */
export interface ConnectorFacts {
  uid: string
  id: string
  name: string
  type: string
  /** A wallet the browser announced: its own icon, as a data URL. */
  icon?: string
  rkDetails?: {
    id: string
    name: string
    rdns?: string
    iconUrl?: string | (() => Promise<string>)
    iconBackground?: string
    installed?: boolean
    isWalletConnectModalConnector?: boolean
  }
}

export interface WalletRow {
  /** The connector's uid: what a press connects with. */
  uid: string
  name: string
  /** An image address, a loader of one, or null for a wallet that has none. */
  icon: string | (() => Promise<string>) | null
  iconBackground: string | null
  /** True for the wallet connected with last time in this browser. */
  lastUsed: boolean
}

export interface ConnectRows {
  rows: WalletRow[]
  /** WalletConnect, which reaches a wallet on a phone through a QR code: its connector's uid and picture, or null when it is not set up. */
  walletConnect: Pick<WalletRow, 'uid' | 'icon' | 'iconBackground'> | null
  /** True when the browser has no wallet of its own. */
  noBrowserWallet: boolean
}

const isPhone = (connector: ConnectorFacts) => connector.type === 'walletConnect' || Boolean(connector.rkDetails?.isWalletConnectModalConnector)

/**
 * The wallets to offer, in order: the one used last, then the wallets the
 * browser announced, then the listed ones. A listed wallet the browser already
 * announced is shown once, and the plain "Browser Wallet" only when the
 * browser has a wallet that did not announce itself.
 */
export function connectRows(connectors: readonly ConnectorFacts[], recentId: string | null): ConnectRows {
  const announced = connectors.filter((c) => !c.rkDetails && c.type === 'injected' && c.id !== 'injected')
  const announcedIds = new Set(announced.map((c) => c.id))
  const listed = connectors.filter((c) => {
    const details = c.rkDetails
    if (!details || isPhone(c)) return false
    if (details.rdns && announcedIds.has(details.rdns)) return false
    if (details.id === 'injected') return announced.length === 0 && details.installed === true
    return true
  })
  const browserFallback = listed.some((c) => c.rkDetails?.id === 'injected')

  const rows: WalletRow[] = [
    ...announced.map((c) => ({ uid: c.uid, name: c.name, icon: c.icon ?? null, iconBackground: null, lastUsed: c.id === recentId })),
    ...listed.map((c) => ({
      uid: c.uid,
      name: c.rkDetails!.name,
      icon: c.rkDetails!.iconUrl ?? null,
      iconBackground: c.rkDetails!.iconBackground ?? null,
      lastUsed: c.id === recentId || c.rkDetails!.id === recentId,
    })),
  ]
  // Stable: only the last-used wallet moves, to the top.
  rows.sort((a, b) => Number(b.lastUsed) - Number(a.lastUsed))
  // Two connectors can answer to one remembered id; the badge goes on one row.
  let seen = false
  for (const row of rows) {
    if (row.lastUsed && seen) row.lastUsed = false
    seen ||= row.lastUsed
  }

  // The connector that hands over its link, so the studio draws the QR code itself; failing that, the one that brings its own window.
  const wc =
    connectors.find((c) => c.rkDetails?.id === 'walletConnect' && !c.rkDetails.isWalletConnectModalConnector) ??
    connectors.find((c) => c.rkDetails?.id === 'walletConnect') ??
    null
  const walletConnect = wc ? { uid: wc.uid, icon: wc.rkDetails?.iconUrl ?? null, iconBackground: wc.rkDetails?.iconBackground ?? null } : null

  return { rows, walletConnect, noBrowserWallet: announced.length === 0 && !browserFallback }
}

/** One plain line for a connection that did not happen. */
export function connectFailure(cause: unknown): string {
  const error = cause as { name?: string; code?: number; shortMessage?: string; message?: string } | null
  if (error?.name === 'UserRejectedRequestError' || error?.code === 4001) return 'Cancelled in the wallet. Nothing was connected.'
  if (error?.code === -32002) return 'The wallet already has a request waiting. Open the wallet and answer it.'
  const reason = (error?.shortMessage ?? error?.message ?? '').split('\n')[0].trim()
  return reason ? `The wallet did not connect: ${/[.!?]$/.test(reason) ? reason : `${reason}.`}` : 'The wallet did not connect. Try again.'
}

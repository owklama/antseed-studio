/**
 * The one wallet configuration of the editor: wagmi on Base mainnet, with the
 * wallets RainbowKit's connect window lists. Everything the editor learns
 * about the user's wallet comes through this config (see walletPort.ts); no
 * other file touches `window.ethereum`. The proof page does not use it.
 *
 * Wallets that need no account with a third party are always listed:
 * - browser wallets (any EIP-6963 wallet is found by wagmi itself and shown as
 *   installed; `injectedWallet` covers older ones that only set window.ethereum);
 * - Coinbase Wallet, which opens its extension when there is one and otherwise
 *   its passkey smart wallet in a popup.
 *
 * WalletConnect needs a project id from WalletConnect (Reown). RainbowKit
 * throws "No projectId found" the moment a WalletConnect-based wallet is built
 * without one (its getWalletConnectConnector), so those wallets are added to
 * the list only when VITE_WALLETCONNECT_PROJECT_ID is set. Without it the list
 * simply has no QR wallets: nothing breaks. The connect window then leaves
 * WalletConnect out, except while developing, where it says how to set it up.
 */
import { connectorsForWallets } from '@rainbow-me/rainbowkit'
import { coinbaseWallet, injectedWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets'
import { createConfig, http, type Config } from 'wagmi'
import { base } from 'wagmi/chains'
import { BASE } from '../network/config.ts'

export const APP_NAME = 'Antseed Studio'

type WalletGroups = Parameters<typeof connectorsForWallets>[0]

/** The connect window's wallet list. `projectId` is the WalletConnect project id, or '' when there is none. */
export function walletGroups(projectId: string): WalletGroups {
  const groups: WalletGroups = [{ groupName: 'Wallets', wallets: [injectedWallet, coinbaseWallet] }]
  // One entry covers every phone wallet: they all scan the same WalletConnect QR code.
  if (projectId) groups.push({ groupName: 'With a phone', wallets: [walletConnectWallet] })
  return groups
}

export function makeWagmiConfig(projectId: string): Config {
  return createConfig({
    chains: [base],
    // The same public endpoint the SDK checks deposits against, so the page and the SDK read one chain.
    transports: { [base.id]: http(BASE.rpcUrl) },
    connectors: connectorsForWallets(walletGroups(projectId), { appName: APP_NAME, projectId }),
    ssr: false,
  })
}

/** '' when VITE_WALLETCONNECT_PROJECT_ID is not set. */
export const WALLETCONNECT_PROJECT_ID: string = (import.meta.env?.VITE_WALLETCONNECT_PROJECT_ID ?? '').trim()

export const wagmiConfig: Config = makeWagmiConfig(WALLETCONNECT_PROJECT_ID)

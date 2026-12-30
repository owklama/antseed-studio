/**
 * The user's wallet as the live store sees it: who is connected, on which
 * chain, and the provider to send a transaction through. The store only knows
 * this small interface, so its tests run with a stand-in and the real one
 * (wagmi) is in one place.
 *
 * There is no "connect" here on purpose. Connecting is something the user does
 * in the connect window, which the top bar opens; the store only hears about
 * the result.
 */
import type { Eip1193Provider } from 'ethers'
import type { Config } from 'wagmi'
import { disconnect, getAccount, switchChain, watchAccount } from 'wagmi/actions'
import { BASE } from '../network/config.ts'

export interface WalletAccount {
  /** `reconnecting` is the moment after a reload while the wallet is asked whether it is still connected. */
  status: 'disconnected' | 'connecting' | 'reconnecting' | 'connected'
  address: string | null
  /** The chain the wallet is on, even when it is not Base. Null when not connected. */
  chainId: number | null
  /** The wallet's name ("MetaMask", "Coinbase Wallet"), or null. */
  walletName: string | null
}

export interface WalletPort {
  account(): WalletAccount
  /** Calls `listener` whenever the account, chain or connection changes. Returns the unsubscribe. */
  watch(listener: (account: WalletAccount) => void): () => void
  /** Asks the wallet to switch to Base. The wallet shows the request. */
  switchToBase(): Promise<void>
  disconnect(): Promise<void>
  /** The connected wallet's EIP-1193 provider, for the four funding transactions. */
  provider(): Promise<Eip1193Provider>
}

export const NO_ACCOUNT: WalletAccount = { status: 'disconnected', address: null, chainId: null, walletName: null }

export function wagmiWallet(config: Config): WalletPort {
  const read = (): WalletAccount => {
    const account = getAccount(config)
    return {
      status: account.status,
      address: account.address ?? null,
      chainId: account.address ? (account.chainId ?? null) : null,
      walletName: account.connector?.name ?? null,
    }
  }
  return {
    account: read,
    watch: (listener) => watchAccount(config, { onChange: () => listener(read()) }),
    switchToBase: async () => {
      await switchChain(config, { chainId: BASE.chainId })
    },
    disconnect: async () => {
      await disconnect(config)
    },
    provider: async () => {
      const connector = getAccount(config).connector
      if (!connector) throw new Error('No wallet is connected')
      return (await connector.getProvider()) as Eip1193Provider
    },
  }
}

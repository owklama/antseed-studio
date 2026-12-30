/** The real things behind the live store: wagmi, the Antseed client, Base, IndexedDB and the encoder. Browser only. */
import { BuyerAlreadyActiveError } from '@antseed/web-sdk'
import { addAsset, assetBytes, assetUrl, onAssetsChange, provideInUse } from '../library'
import { findApp, openAppClient } from '../network/appBuyer.ts'
import { listSellers, listSellersWithoutBuyer, openClient, paymentSignatures } from '../network/client.ts'
import { approveDeposit, depositFor, readBuyerAccount, readWalletBalances, setOperator, walletErrorText, withdrawTo } from '../network/wallet.ts'
import { openResultStore } from './results.ts'
import { OtherTabError, type LiveDeps } from './store.ts'
import { wagmiConfig } from './wagmi.ts'
import { wagmiWallet } from './walletPort.ts'

export function browserDeps(): LiveDeps {
  return {
    wallet: wagmiWallet(wagmiConfig),
    keyStore: globalThis.localStorage,
    async openClient(privateKey, events) {
      try {
        const client = await openClient(privateKey, {
          onPath: (path) => events.onNote(path === 'relay' ? 'Connected through a TURN relay' : path === 'direct' ? 'Connected straight to the seller' : 'Connected'),
          onError: (message) => events.onNote(`Connection problem: ${message}`),
        })
        return {
          sellers: () => listSellers(client),
          // Only `request` is handed on: nothing that shares this connection can close it under a running edit.
          connect: async (seller) => {
            const session = await client.connect(seller)
            return { request: (input, callbacks) => session.request(input, callbacks) }
          },
          close: () => client.close(),
          paymentSignatures: () => paymentSignatures(client),
        }
      } catch (cause) {
        if (cause instanceof Error && cause.cause instanceof BuyerAlreadyActiveError) throw new OtherTabError(cause.message, { cause })
        throw cause
      }
    },
    app: {
      find: () => findApp(),
      // Sellers and prices are read as always; the app only pays.
      openClient: () => openAppClient(() => listSellersWithoutBuyer()),
    },
    chain: { readBuyerAccount, readWalletBalances, setOperator, approveDeposit, depositFor, withdrawTo },
    errorText: walletErrorText,
    listSellers: () => listSellersWithoutBuyer(),
    results: openResultStore(),
    assets: {
      add: addAsset,
      url: assetUrl,
      bytes: assetBytes,
      provideInUse,
      watch: (listener) => onAssetsChange((assets) => listener(new Set(assets.map((asset) => asset.id)))),
    },
    async measure(video) {
      const { probeVideo } = await import('../media/probe.ts')
      const { width, height } = await probeVideo(video)
      return width > 0 && height > 0 ? { width, height } : null
    },
    async restoreSound(result, original, range) {
      const { restoreSound } = await import('../media/sound.ts')
      const outcome = await restoreSound(result, original, range)
      return outcome.kind === 'added' ? outcome.file : null
    },
    async loadOriginal(clip) {
      // The clip's address is an object URL of the user's file, or a file of the site for the demo trailer.
      const response = await fetch(clip.url)
      if (!response.ok) throw new Error(`The video could not be read (HTTP ${response.status})`)
      return response.blob()
    },
    async prepare(original, range, options) {
      // The video toolkit is large and only needed once an edit starts, so it loads then.
      const [{ prepareSource }, { probeVideo }, { encodeSource }] = await Promise.all([import('./prepare.ts'), import('../media/probe.ts'), import('./encode.ts')])
      return prepareSource(original, range, { probe: probeVideo, encode: encodeSource }, options)
    },
    now: () => Date.now(),
  }
}

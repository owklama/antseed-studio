/**
 * The studio's buyer, opened outside a browser. It is the same client with
 * the same payment code; three things a browser gives for free are handed to
 * it here: WebRTC (the `node-datachannel` module), durable payment state (a
 * file) and the one-buyer-at-a-time lock (a file).
 */
import { AntseedWebClient, BuyerAlreadyActiveError, type SellerSummary } from '@antseed/web-sdk'
import { RTCPeerConnection } from 'node-datachannel/polyfill'
import { countingSigner, lingeringWebSocket } from '../../src/network/client.ts'
import { BASE } from '../../src/network/config.ts'
import { reasonOf } from '../../src/lib/errors.ts'
import type { EditSession } from '../../src/network/paidCreate.ts'
import { FileChannelStore } from './channelFile.ts'
import type { Home } from './home.ts'
import { fileLocks } from './lock.ts'

export interface Buyer {
  address: string
  sellers(): Promise<SellerSummary[]>
  connect(seller: SellerSummary): Promise<EditSession>
  /** Payment authorizations signed since the buyer opened. */
  signatures(): number
  /** What those authorizations let sellers claim in all, in USDC base units: read from each one as it is signed. */
  signedUsdc(): bigint
  close(): Promise<void>
}

/** What the payment code itself may sign for one request when no limit is given: the buyer's own default. */
const USUAL_REQUEST_CEILING_USDC = 500_000n

/**
 * The limits handed to the payment code, so they hold at the signature and
 * not only at the quote:
 * - a seller's claimed cost is accepted only up to the buyer's own estimate,
 *   never the 1.4 times the buyer allows by default, so what is signed for a
 *   picture is what was quoted and counted;
 * - no single request may be signed above the limit for one job. The buyer's
 *   usual ceiling stays where the limit is higher: this only ever tightens.
 * A video is signed at its advertised price exactly, by the buyer's own rule.
 */
export function paymentLimits(perJobUsdc: bigint | null): { costToleranceMultiplier: number; maxPerRequestUsdc: bigint } {
  const ceiling = perJobUsdc !== null && perJobUsdc < USUAL_REQUEST_CEILING_USDC ? perJobUsdc : USUAL_REQUEST_CEILING_USDC
  return { costToleranceMultiplier: 1, maxPerRequestUsdc: ceiling }
}

export async function openBuyer(privateKey: string, home: Home, onError: (message: string) => void = () => {}, perJobUsdc: bigint | null = null): Promise<Buyer> {
  const channelStore = new FileChannelStore(home.path('channels.json'))
  // A channel kept from an earlier run already has a total signed: only what is signed above it is new.
  const carried = channelStore.signedTotals()
  const { signer, signatures, signedUsdc } = countingSigner(privateKey, (channel) => carried.get(channel) ?? 0n)
  let client: AntseedWebClient
  try {
    client = await AntseedWebClient.create({
      relayUrl: home.relayUrl,
      wallet: signer,
      env: {
        RTCPeerConnection: RTCPeerConnection as unknown as typeof globalThis.RTCPeerConnection,
        // The bridge to a seller outlives the moment the data channel opens: see BRIDGE_LINGER_MS.
        WebSocket: lingeringWebSocket() as typeof WebSocket,
      },
      payment: {
        chainId: BASE.chainId,
        channelsContractAddress: BASE.channelsContractAddress,
        depositsContractAddress: BASE.depositsContractAddress,
        usdcAddress: BASE.usdcAddress,
        rpcUrl: BASE.rpcUrl,
        ...paymentLimits(perJobUsdc),
      },
      channelStore,
      persistence: { locks: fileLocks(home.path('buyer.lock')) },
      onError: (error) => onError(error.message),
    })
  } catch (cause) {
    if (cause instanceof BuyerAlreadyActiveError) {
      throw new Error('Another Antseed Studio MCP server is already running with this agent wallet. Only one may sign at a time: stop that one first.', { cause })
    }
    throw cause
  }
  return {
    address: signer.address,
    async sellers() {
      try {
        return await client.sellers()
      } catch (cause) {
        const reason = reasonOf(cause)
        if (/stale/.test(reason)) throw new Error('The relay is still looking for sellers. It takes a minute or two after it starts: ask again shortly.', { cause })
        if (/ECONNREFUSED|fetch failed/i.test(reason)) throw new Error(`No relay answers at ${home.relayUrl}. Start it with "pnpm relay" in the studio folder.`, { cause })
        throw cause
      }
    },
    connect: (seller) => client.connect(seller),
    signatures,
    signedUsdc,
    close: () => client.close(),
  }
}

/**
 * The page's buyer on the network: the SDK client opened with durable storage
 * (signed payment state survives a reload) and a lock that keeps a second tab
 * from signing on the same buyer.
 */
import { AntseedWebClient, BuyerAlreadyActiveError, sellerSummaryFromMetadata, toPeerId, type SellerSession, type SellerSummary } from '@antseed/web-sdk'
import { Wallet } from 'ethers'
import { BASE, RELAY_URL } from './config.ts'
import { reasonOf } from '../lib/errors.ts'

/**
 * How long the signaling bridge to a seller stays open after the SDK asks to
 * close it. The SDK closes the bridge the instant the data channel opens. A
 * seller that has not yet seen its own end of the channel open takes that as
 * "signaling closed before the connection opened" and tears the connection
 * down, so about half of all new connections died within a second or two,
 * with or without a request on them (measured on 2026-12-25: 5 of 10 with the
 * immediate close, 0 of 13 with the close held back by 1 s or more). Holding
 * the close back costs one relay slot for these few seconds and nothing else.
 */
export const BRIDGE_LINGER_MS = 5_000

interface SocketClass {
  new (url: string | URL, protocols?: string | string[]): WebSocket
  readonly OPEN: number
}

/**
 * A WebSocket class whose first `close()` on an open socket waits `lingerMs`
 * before it really closes. A second `close()` (the SDK's, when the connection
 * itself ends) closes at once. A socket that is not open closes as usual.
 */
export function lingeringWebSocket(Base: SocketClass = globalThis.WebSocket, lingerMs: number = BRIDGE_LINGER_MS): SocketClass {
  return class LingeringWebSocket extends Base {
    #waiting: ReturnType<typeof setTimeout> | null = null
    #asked = false

    close(code?: number, reason?: string): void {
      if (this.readyState === Base.OPEN && !this.#asked) {
        this.#asked = true
        this.#waiting = setTimeout(() => {
          this.#waiting = null
          super.close(code, reason)
        }, lingerMs)
        return
      }
      if (this.#waiting !== null) {
        clearTimeout(this.#waiting)
        this.#waiting = null
      }
      super.close(code, reason)
    }
  }
}

/**
 * The buyer's signing key, counting what it signs for payment. Every payment
 * authorization the SDK produces (a reserve for a payment channel, a spending
 * authorization, a free-usage one) is an EIP-712 signature by this key and
 * nothing else is: connecting to a seller signs plain messages. So a count
 * that did not move across a request proves the buyer authorized no payment
 * for it, and a seller can take nothing from the deposit without one.
 *
 * `signedUsdc` is how much those signatures let sellers claim in all: the
 * amount is in what is signed, so it is read there and not taken from a
 * seller's word or from a quote.
 */
export function countingSigner(privateKey: string, alreadySigned: (channelId: string) => bigint = () => 0n): { signer: Wallet; signatures(): number; signedUsdc(): bigint } {
  let count = 0
  let signed = 0n
  /** The highest running total signed for each payment channel. */
  const totals = new Map<string, bigint>()
  class CountingWallet extends Wallet {
    signTypedData(...args: Parameters<Wallet['signTypedData']>): Promise<string> {
      count += 1
      signed += spendingAdvance(args[1], args[2], totals, alreadySigned)
      return super.signTypedData(...args)
    }
  }
  const key = privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`
  return { signer: new CountingWallet(key), signatures: () => count, signedUsdc: () => signed }
}

/**
 * How much more a seller can claim once this is signed, in USDC base units.
 * Only a spending authorization lets a seller claim anything, and it names a
 * running total for one channel: what it adds is that total less the highest
 * one signed for the channel before. `alreadySigned` gives the total a channel
 * stood at before this signer saw it, for one carried over a restart.
 */
function spendingAdvance(types: Record<string, unknown>, value: Record<string, unknown>, totals: Map<string, bigint>, alreadySigned: (channelId: string) => bigint): bigint {
  if (!('SpendingAuth' in types)) return 0n
  const channel = String(value.channelId).toLowerCase()
  const total = BigInt(value.cumulativeAmount as bigint | string | number)
  const before = totals.get(channel) ?? alreadySigned(channel)
  if (total <= before) return 0n
  totals.set(channel, total)
  return total - before
}

const signatureCounts = new WeakMap<AntseedWebClient, () => number>()

/** How many payment authorizations this client's buyer key has signed since it opened; null for a client `openClient` did not make. */
export function paymentSignatures(client: AntseedWebClient): number | null {
  return signatureCounts.get(client)?.() ?? null
}

export interface NetworkEvents {
  /** How the browser reaches the seller once connected: straight, or through a TURN relay. */
  onPath?(path: 'direct' | 'relay' | 'unknown'): void
  /** A connection or payment-storage failure that happened outside a request. */
  onError?(message: string): void
}

export async function openClient(privateKey: string, events: NetworkEvents = {}): Promise<AntseedWebClient> {
  const { signer, signatures } = countingSigner(privateKey)
  try {
    const client = await AntseedWebClient.create({
      relayUrl: RELAY_URL,
      // The same key as before, wrapped only to count its payment signatures.
      wallet: signer,
      // See BRIDGE_LINGER_MS: the bridge outlives the moment the data channel opens.
      ...(typeof globalThis.WebSocket === 'function' ? { env: { WebSocket: lingeringWebSocket() as typeof WebSocket } } : {}),
      payment: {
        chainId: BASE.chainId,
        channelsContractAddress: BASE.channelsContractAddress,
        depositsContractAddress: BASE.depositsContractAddress,
        usdcAddress: BASE.usdcAddress,
        rpcUrl: BASE.rpcUrl,
      },
      connection: { onConnectionInfo: (info) => events.onPath?.(info.path) },
      onError: (error) => events.onError?.(error.message),
      onPersistenceError: (error) => events.onError?.(`Payment state could not be saved: ${error.message}`),
    })
    signatureCounts.set(client, signatures)
    return client
  } catch (cause) {
    if (cause instanceof BuyerAlreadyActiveError) {
      throw new Error('This buyer is open in another tab. Close that tab, then reload this one.', { cause })
    }
    throw cause
  }
}

/** A failure to list sellers, as the reason a person can act on. */
function sellerListError(cause: unknown): unknown {
  const message = reasonOf(cause)
  if (cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError')) {
    return new Error(`The relay at ${RELAY_URL} did not answer. Check that it is running, then check again.`, { cause })
  }
  if (/stale/.test(message)) return new Error('The relay is still looking for sellers. Give it a minute after starting, then check again.', { cause })
  if (/Failed to fetch|NetworkError|Load failed|ECONNREFUSED|fetch failed/i.test(message)) {
    return new Error(`No relay at ${RELAY_URL}. Start it with "pnpm relay" and check again.`, { cause })
  }
  return cause
}

/** Relay reachability and its seller list, with a plain reason when it fails. */
export async function listSellers(client: AntseedWebClient): Promise<SellerSummary[]> {
  try {
    return await client.sellers()
  } catch (cause) {
    throw sellerListError(cause)
  }
}

/** How long the relay has to answer with its seller list. One that takes the connection and then says nothing would otherwise never be reported. */
export const SELLERS_TIMEOUT_MS = 10_000

/** A seller snapshot older than this is not trusted, as in the SDK. */
const MAX_SNAPSHOT_AGE_MS = 15 * 60_000

interface RelaySellers {
  updatedAt?: string
  peers?: Parameters<typeof sellerSummaryFromMetadata>[0][]
  static?: { peerId: string; host: string; port: number }[]
}

/**
 * The relay's seller list read without a buyer, so prices can be shown before
 * a wallet is connected. Asking the relay needs no key and tells it nothing
 * about the visitor. Reads the same answer the same way as the SDK's
 * `client.sellers()` (0.1.65): the relay's fixed sellers, plus the discovered
 * ones while the snapshot is fresh.
 */
export async function listSellersWithoutBuyer(fetcher: typeof fetch = fetch, now: () => number = Date.now, timeoutMs: number = SELLERS_TIMEOUT_MS): Promise<SellerSummary[]> {
  try {
    // The limit covers the body as well as the first answer.
    const response = await fetcher(`${RELAY_URL.replace(/\/$/, '')}/sellers`, { signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) throw new Error(`relay /sellers failed: ${response.status}`)
    const body = (await response.json()) as RelaySellers
    const peers = body.peers ?? []
    const fixed = body.static ?? []
    let useDiscovered = peers.length > 0
    if (useDiscovered) {
      const updatedAt = Date.parse(body.updatedAt ?? '')
      if (!Number.isFinite(updatedAt) || now() - updatedAt > MAX_SNAPSHOT_AGE_MS) {
        if (fixed.length === 0) throw new Error('relay seller snapshot is stale')
        useDiscovered = false
      }
    }
    const byId = new Map<string, SellerSummary>()
    // One seller's unreadable entry does not hide the others: each is read on its own.
    for (const entry of fixed) {
      try {
        const peerId = toPeerId(entry.peerId.toLowerCase())
        byId.set(peerId, { peerId, providers: [], publicAddress: `${entry.host}:${entry.port}` } as SellerSummary)
      } catch {
        continue
      }
    }
    if (useDiscovered) {
      for (const metadata of peers) {
        try {
          const peer = sellerSummaryFromMetadata(metadata)
          byId.set(peer.peerId, peer)
        } catch {
          continue
        }
      }
    }
    return [...byId.values()]
  } catch (cause) {
    throw sellerListError(cause)
  }
}

export type { AntseedWebClient, SellerSession, SellerSummary }

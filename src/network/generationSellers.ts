/**
 * The relay's public seller list, read without a buyer.
 *
 * The list is the same one the buyer's client reads (`GET /sellers`): anyone
 * may ask for it, and asking sends nothing about the user. The Image and
 * Video pages use it to show real models and real prices before a wallet is
 * connected. Nothing can be bought through it.
 */
import { sellerSummaryFromMetadata, type PeerMetadata, type SellerSummary } from '@antseed/web-sdk'
import { RELAY_URL } from './config.ts'

/** How long the relay has to answer. One that takes the connection and then says nothing would otherwise leave the pages looking for sellers for ever. */
export const SELLERS_TIMEOUT_MS = 10_000

/** As the SDK's client: a list older than this is not trusted. */
const MAX_LIST_AGE_MS = 15 * 60_000

export interface PublicSellersDeps {
  relayUrl?: string
  fetcher?: (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>
  now?: () => number
  timeoutMs?: number
}

/** Every seller the relay has found, or a plain reason why the list cannot be read. */
export async function readPublicSellers({ relayUrl = RELAY_URL, fetcher = (url, init) => fetch(url, init), now = Date.now, timeoutMs = SELLERS_TIMEOUT_MS }: PublicSellersDeps = {}): Promise<SellerSummary[]> {
  // One limit for the whole read, the body included.
  const signal = AbortSignal.timeout(timeoutMs)
  let response
  try {
    response = await fetcher(`${relayUrl.replace(/\/$/, '')}/sellers`, { signal })
  } catch (cause) {
    throw new Error(`no relay answered at ${relayUrl}`, { cause })
  }
  if (!response.ok) throw new Error(`the relay answered HTTP ${response.status}`)
  let body
  try {
    body = (await response.json()) as { peers?: unknown; updatedAt?: unknown } | null
  } catch (cause) {
    if (signal.aborted) throw new Error(`the relay at ${relayUrl} stopped answering`, { cause })
    throw cause
  }
  const peers = Array.isArray(body?.peers) ? (body.peers as PeerMetadata[]) : []
  if (peers.length === 0) return []
  const updatedAt = typeof body?.updatedAt === 'string' ? Date.parse(body.updatedAt) : Number.NaN
  if (!Number.isFinite(updatedAt) || now() - updatedAt > MAX_LIST_AGE_MS) throw new Error('the relay is still looking for sellers; give it a minute')
  const sellers: SellerSummary[] = []
  for (const metadata of peers) {
    try {
      sellers.push(sellerSummaryFromMetadata(metadata))
    } catch {
      // One seller's unreadable entry does not hide the others.
    }
  }
  return sellers
}

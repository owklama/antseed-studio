/**
 * Downloads a picture a seller answered with as a link. The seller chooses
 * the link and this machine fetches it, so the link is held to what a picture
 * on the public internet needs and nothing more:
 *
 * - https only, so the host must prove the name it was asked for by;
 * - no redirect is followed: the address that was checked is the one fetched;
 * - a name that resolves to this machine or to a private network is refused,
 *   whichever of its addresses says so: a link must not reach a router, a
 *   cloud metadata service or a server that only listens locally;
 * - the body is counted as it arrives and dropped once it is larger than any
 *   picture, whatever length the host declared.
 */
import { lookup as dnsLookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { MAX_LINKED_PICTURE_BYTES } from '../../src/create/liveBackend.ts'

const LINK_TIMEOUT_MS = 60_000

/** Addresses that are not a host on the public internet: this machine, private and shared networks, link-local, multicast and reserved ranges. */
const notPublic = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  notPublic.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of [
  ['::', 127],
  // An IPv4 address written as IPv6 (::ffff:10.0.0.1) is judged by the IPv4 list above. These prefixes carry one to an IPv4 network, and are closed whole.
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  notPublic.addSubnet(network, prefix, 'ipv6')
}

/** True for an address a seller's link may be fetched from. Anything that is not an address is refused. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 0) return false
  return !notPublic.check(address, family === 4 ? 'ipv4' : 'ipv6')
}

export interface LinkFetchDeps {
  fetch?: typeof globalThis.fetch
  /** Every address a host name resolves to. */
  lookup?(host: string): Promise<{ address: string }[]>
  maxBytes?: number
}

/** The `fetchLink` the server gives the studio's backend. Throws the plain reason a link was not downloaded. */
export function guardedLinkFetch({ fetch = globalThis.fetch, lookup = (host) => dnsLookup(host, { all: true }), maxBytes = MAX_LINKED_PICTURE_BYTES }: LinkFetchDeps = {}) {
  return async (link: string): Promise<Blob> => {
    let url: URL
    try {
      url = new URL(link)
    } catch {
      throw new Error('the link is not a web address')
    }
    if (url.protocol !== 'https:') throw new Error('the link is not https')
    // An IPv6 address sits in brackets in a URL.
    const host = url.hostname.replace(/^\[|\]$/g, '')
    const addresses = isIP(host) ? [host] : (await lookup(host)).map((each) => each.address)
    if (addresses.length === 0) throw new Error('the host of the link has no address')
    if (!addresses.every(isPublicAddress)) throw new Error('the link points at this machine or a private network')

    // No cookies and no referrer: the host only learns that someone fetched the picture.
    const response = await fetch(url, { redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(LINK_TIMEOUT_MS) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const tooLarge = () => new Error('the file is too large to be a picture')
    if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
      await response.body?.cancel().catch(() => {})
      throw tooLarge()
    }
    if (!response.body) return new Blob([])
    // The declared length is the host's word. The bytes are counted as they come.
    const chunks: Uint8Array[] = []
    let bytes = 0
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => {})
        throw tooLarge()
      }
      chunks.push(value)
    }
    return new Blob(chunks as BlobPart[], { type: response.headers.get('content-type') ?? '' })
  }
}

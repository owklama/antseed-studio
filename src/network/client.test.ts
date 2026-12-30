import { verifyTypedData } from 'ethers'
import { describe, expect, it, vi } from 'vitest'
import { BRIDGE_LINGER_MS, SELLERS_TIMEOUT_MS, countingSigner, lingeringWebSocket, listSellersWithoutBuyer } from './client.ts'
import { RELAY_URL } from './config.ts'

/** A stand-in for the browser's WebSocket: records each real close. */
class FakeSocket {
  static readonly OPEN = 1
  readyState = 1
  closes: [number | undefined, string | undefined][] = []
  url: string
  constructor(url: string | URL) {
    this.url = String(url)
  }
  close(code?: number, reason?: string): void {
    this.closes.push([code, reason])
    this.readyState = 3
  }
}

type Socket = FakeSocket & WebSocket
const make = (lingerMs?: number) => new (lingeringWebSocket(FakeSocket as never, lingerMs))('ws://relay/bridge/x') as unknown as Socket

describe('the signaling bridge outlives the moment the data channel opens', () => {
  it('holds the first close of an open socket back, then closes with the same code and reason', () => {
    vi.useFakeTimers()
    try {
      const socket = make()
      socket.close(1000, 'done')
      expect(socket.closes).toEqual([])
      expect(socket.readyState).toBe(1)
      vi.advanceTimersByTime(BRIDGE_LINGER_MS - 1)
      expect(socket.closes).toEqual([])
      vi.advanceTimersByTime(1)
      expect(socket.closes).toEqual([[1000, 'done']])
    } finally {
      vi.useRealTimers()
    }
  })

  it('closes at once on the second close, and only once', () => {
    vi.useFakeTimers()
    try {
      const socket = make(5_000)
      socket.close(1000, 'done')
      socket.close(1000, 'connection ended')
      expect(socket.closes).toEqual([[1000, 'connection ended']])
      vi.advanceTimersByTime(60_000)
      expect(socket.closes).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('closes a socket that is not open at once', () => {
    const socket = make()
    socket.readyState = 0
    socket.close()
    expect(socket.closes).toHaveLength(1)
  })
})

describe('counting what the buyer key signs for payment', () => {
  const KEY = `0x${'11'.repeat(32)}`
  const DOMAIN = { name: 'Test', version: '1', chainId: 8453 }
  const TYPES = { ReserveAuth: [{ name: 'maxAmount', type: 'uint256' }] }

  it('counts each typed-data signature and still signs as the same key', async () => {
    const { signer, signatures } = countingSigner(KEY)
    expect(signatures()).toBe(0)
    const signature = await signer.signTypedData(DOMAIN, TYPES, { maxAmount: 159_250n })
    expect(signatures()).toBe(1)
    expect(verifyTypedData(DOMAIN, TYPES, { maxAmount: 159_250n }, signature)).toBe(signer.address)
    await signer.signTypedData(DOMAIN, TYPES, { maxAmount: 1n })
    expect(signatures()).toBe(2)
  })

  it('does not count the plain messages that connecting to a seller signs', async () => {
    const { signer, signatures } = countingSigner(KEY.slice(2))
    await signer.signMessage('hello')
    expect(signatures()).toBe(0)
  })
})

describe('adding up what the buyer key signs away', () => {
  const KEY = `0x${'11'.repeat(32)}`
  const DOMAIN = { name: 'Test', version: '1', chainId: 8453 }
  const SPENDING = {
    SpendingAuth: [
      { name: 'channelId', type: 'bytes32' },
      { name: 'cumulativeAmount', type: 'uint256' },
      { name: 'metadataHash', type: 'bytes32' },
    ],
  }
  const RESERVE = { ReserveAuth: [{ name: 'maxAmount', type: 'uint256' }] }
  const ONE = `0x${'aa'.repeat(32)}`
  const TWO = `0x${'bb'.repeat(32)}`
  const spend = (channelId: string, cumulativeAmount: bigint) => ({ channelId, cumulativeAmount, metadataHash: `0x${'00'.repeat(32)}` })

  it('counts what each spending authorization adds to its channel\'s running total', async () => {
    const { signer, signedUsdc } = countingSigner(KEY)
    await signer.signTypedData(DOMAIN, SPENDING, spend(ONE, 500_000n))
    expect(signedUsdc()).toBe(500_000n)
    await signer.signTypedData(DOMAIN, SPENDING, spend(ONE, 530_000n))
    expect(signedUsdc()).toBe(530_000n)
    // The same total signed again, as a close does, adds nothing; another channel has a total of its own.
    await signer.signTypedData(DOMAIN, SPENDING, spend(ONE.toUpperCase().replace('0X', '0x'), 530_000n))
    await signer.signTypedData(DOMAIN, SPENDING, spend(TWO, 150_000n))
    expect(signedUsdc()).toBe(680_000n)
  })

  it('counts nothing for a reserve, which locks deposit and lets a seller claim nothing', async () => {
    const { signer, signedUsdc } = countingSigner(KEY)
    await signer.signTypedData(DOMAIN, RESERVE, { maxAmount: 1_000_000n })
    expect(signedUsdc()).toBe(0n)
  })

  it('counts only what is signed above the total a channel was carried over with', async () => {
    const { signer, signedUsdc } = countingSigner(KEY, (channel) => (channel === ONE ? 400_000n : 0n))
    await signer.signTypedData(DOMAIN, SPENDING, spend(ONE, 430_000n))
    expect(signedUsdc()).toBe(30_000n)
  })
})

describe('the seller list without a buyer', () => {
  const PEER = 'ab'.repeat(20)
  const metadata = { peerId: PEER, displayName: 'Seller', publicAddress: '1.2.3.4:6882', providers: [], capabilities: ['transport.webrtc.v1'] }
  const answer = (body: unknown, ok = true, status = 200) => (async () => ({ ok, status, json: async () => body })) as unknown as typeof fetch
  const NOW = Date.parse('2026-12-25T00:10:00Z')

  it('asks the relay for /sellers and reads the discovered sellers', async () => {
    const asked: string[] = []
    const fetcher = (async (url: string) => (asked.push(url), { ok: true, status: 200, json: async () => ({ updatedAt: '2026-12-25T00:00:00Z', peers: [metadata], static: [] }) })) as unknown as typeof fetch
    const sellers = await listSellersWithoutBuyer(fetcher, () => NOW)
    expect(asked).toEqual([`${RELAY_URL}/sellers`])
    expect(sellers).toHaveLength(1)
    expect(sellers[0]).toMatchObject({ peerId: PEER, displayName: 'Seller', publicAddress: '1.2.3.4:6882' })
  })

  it('keeps the readable sellers when one entry is malformed', async () => {
    const mixed = answer({ updatedAt: '2026-12-25T00:00:00Z', peers: [null, { peerId: 'not a peer id' }, metadata], static: [{ host: '5.6.7.8', port: 6882 }] })
    const sellers = await listSellersWithoutBuyer(mixed, () => NOW)
    expect(sellers.map((seller) => seller.peerId)).toEqual([PEER])
  })

  it('refuses a snapshot older than fifteen minutes, with the plain reason', async () => {
    const stale = answer({ updatedAt: '2026-12-24T23:00:00Z', peers: [metadata], static: [] })
    await expect(listSellersWithoutBuyer(stale, () => NOW)).rejects.toThrow(/still looking for sellers/)
  })

  it('falls back to the relay’s fixed sellers when the snapshot is stale', async () => {
    const stale = answer({ updatedAt: '2026-12-24T23:00:00Z', peers: [metadata], static: [{ peerId: 'CD'.repeat(20), host: '5.6.7.8', port: 6882 }] })
    const sellers = await listSellersWithoutBuyer(stale, () => NOW)
    expect(sellers).toEqual([{ peerId: 'cd'.repeat(20), providers: [], publicAddress: '5.6.7.8:6882' }])
  })

  it('says how to start the relay when it is not there', async () => {
    const down = (async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    await expect(listSellersWithoutBuyer(down)).rejects.toThrow(/No relay at .*pnpm relay/)
  })

  it('reports a relay error', async () => {
    await expect(listSellersWithoutBuyer(answer({}, false, 503))).rejects.toThrow(/503/)
  })

  it('gives up on a relay that takes the connection and never answers, and says so', async () => {
    let signal: AbortSignal | undefined
    const silent = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        signal = init?.signal ?? undefined
        signal?.addEventListener('abort', () => reject(signal?.reason))
      })) as unknown as typeof fetch
    await expect(listSellersWithoutBuyer(silent, () => NOW, 20)).rejects.toThrow(/The relay at .* did not answer/)
    expect(signal?.aborted).toBe(true)
  })

  it('gives up on a relay that starts its answer and never finishes it', async () => {
    const half = (async (_url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: () => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))),
    })) as unknown as typeof fetch
    await expect(listSellersWithoutBuyer(half, () => NOW, 20)).rejects.toThrow(/The relay at .* did not answer/)
  })

  it('gives the relay ten seconds by default', () => {
    expect(SELLERS_TIMEOUT_MS).toBe(10_000)
  })
})

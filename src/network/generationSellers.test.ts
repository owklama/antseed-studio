import { describe, expect, it } from 'vitest'
import { SAMPLE_SELLERS, SAMPLE_SNAPSHOT } from './fixtures/generationSellers'
import { SELLERS_TIMEOUT_MS, readPublicSellers } from './generationSellers'

const NOW = Date.parse('2026-12-25T10:00:00Z')
const answer = (body: unknown, status = 200) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })

describe('the relay’s public seller list', () => {
  it('asks the relay for /sellers and nothing else', async () => {
    const asked: string[] = []
    await readPublicSellers({
      relayUrl: 'http://relay.test/',
      now: () => NOW,
      fetcher: async (url) => {
        asked.push(url)
        return { ok: true, status: 200, json: async () => ({ peers: [], updatedAt: new Date(NOW).toISOString() }) }
      },
    })
    expect(asked).toEqual(['http://relay.test/sellers'])
  })

  it('reads the sellers of a fresh list', async () => {
    const body = { peers: SAMPLE_SNAPSHOT, updatedAt: new Date(NOW - 60_000).toISOString() }
    const sellers = await readPublicSellers({ now: () => NOW, fetcher: answer(body) })
    expect(sellers.map((seller) => seller.peerId)).toEqual(SAMPLE_SELLERS.map((seller) => seller.peerId))
  })

  it('is empty when the relay knows no seller', async () => {
    expect(await readPublicSellers({ now: () => NOW, fetcher: answer({ peers: [] }) })).toEqual([])
  })

  it('refuses a list that is too old to trust', async () => {
    const body = { peers: SAMPLE_SNAPSHOT, updatedAt: new Date(NOW - 16 * 60_000).toISOString() }
    await expect(readPublicSellers({ now: () => NOW, fetcher: answer(body) })).rejects.toThrow('still looking for sellers')
  })

  it('says so when the relay is not there or refuses', async () => {
    await expect(readPublicSellers({ relayUrl: 'http://relay.test', fetcher: async () => Promise.reject(new TypeError('Failed to fetch')) })).rejects.toThrow(
      'no relay answered at http://relay.test',
    )
    await expect(readPublicSellers({ fetcher: answer({}, 503) })).rejects.toThrow('the relay answered HTTP 503')
  })

  it('gives up on a relay that takes the connection and never answers', async () => {
    let signal: AbortSignal | undefined
    const silent = (_url: string, init: { signal: AbortSignal }) =>
      new Promise<never>((_resolve, reject) => {
        signal = init.signal
        init.signal.addEventListener('abort', () => reject(init.signal.reason))
      })
    await expect(readPublicSellers({ relayUrl: 'http://relay.test', fetcher: silent, timeoutMs: 20 })).rejects.toThrow('no relay answered at http://relay.test')
    expect(signal?.aborted).toBe(true)
  })

  it('gives up on a relay that starts its answer and never finishes it', async () => {
    const half = async (_url: string, init: { signal: AbortSignal }) => ({
      ok: true,
      status: 200,
      json: () => new Promise<never>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
    })
    await expect(readPublicSellers({ relayUrl: 'http://relay.test', fetcher: half, timeoutMs: 20 })).rejects.toThrow('the relay at http://relay.test stopped answering')
  })

  it('gives the relay ten seconds by default', () => {
    expect(SELLERS_TIMEOUT_MS).toBe(10_000)
  })
})

import { describe, expect, it } from 'vitest'
import { JPEG } from '../../src/create/testKit.ts'
import { guardedLinkFetch, isPublicAddress } from './linkFetch.ts'

const PUBLIC = [{ address: '93.184.215.14' }, { address: '2606:2800:21f:cb07:6820:80da:af6b:8b2c' }]

/** A fetch that records what it was asked and answers with the given body, in pieces of `piece` bytes. */
function fakeFetch(body: Uint8Array, { status = 200, headers = {} as Record<string, string>, piece = body.length || 1 } = {}) {
  const calls: { url: string; init: RequestInit }[] = []
  let read = 0
  const fetch = (async (url: URL, init: RequestInit) => {
    calls.push({ url: String(url), init })
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (read >= body.length) return controller.close()
        controller.enqueue(body.subarray(read, read + piece))
        read += piece
      },
    })
    return new Response(stream, { status, headers })
  }) as unknown as typeof globalThis.fetch
  return { fetch, calls, read: () => read }
}

describe('the address guard', () => {
  it('lets a public address through', () => {
    for (const address of ['93.184.215.14', '8.8.8.8', '172.15.255.255', '172.32.0.1', '2606:4700:4700::1111']) expect(isPublicAddress(address), address).toBe(true)
  })

  it('refuses this machine, private, link-local and unique-local addresses', () => {
    const closed = ['127.0.0.1', '127.8.9.10', '0.0.0.0', '10.0.0.5', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '255.255.255.255']
    const closed6 = ['::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456:789a::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.5', '::ffff:7f00:1', '64:ff9b::7f00:1']
    for (const address of [...closed, ...closed6]) expect(isPublicAddress(address), address).toBe(false)
  })

  it('refuses what is not an address at all', () => {
    for (const text of ['', 'localhost', '127.1', '0x7f000001', '1.2.3.4.5']) expect(isPublicAddress(text), text).toBe(false)
  })
})

describe('fetching a seller’s link', () => {
  it('downloads a picture from a public https host, following no redirect and sending no cookies', async () => {
    const { fetch, calls } = fakeFetch(JPEG, { headers: { 'content-type': 'image/jpeg' } })
    const asked: string[] = []
    const fetchLink = guardedLinkFetch({ fetch, lookup: async (host) => (asked.push(host), PUBLIC) })
    const picture = await fetchLink('https://cdn.example/fox.jpg')
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(JPEG)
    expect(picture.type).toBe('image/jpeg')
    expect(asked).toEqual(['cdn.example'])
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://cdn.example/fox.jpg')
    expect(calls[0].init).toMatchObject({ redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' })
  })

  it('refuses anything but https before asking for an address', async () => {
    const { fetch, calls } = fakeFetch(JPEG)
    const asked: string[] = []
    const fetchLink = guardedLinkFetch({ fetch, lookup: async (host) => (asked.push(host), PUBLIC) })
    for (const link of ['http://cdn.example/fox.jpg', 'file:///etc/passwd', 'ftp://cdn.example/fox.jpg', 'data:image/jpeg;base64,AAAA']) await expect(fetchLink(link)).rejects.toThrow('the link is not https')
    await expect(fetchLink('not a link')).rejects.toThrow('the link is not a web address')
    expect(asked).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('refuses a host when any of its addresses is on this machine or a private network', async () => {
    const { fetch, calls } = fakeFetch(JPEG)
    const refused = 'the link points at this machine or a private network'
    await expect(guardedLinkFetch({ fetch, lookup: async () => [{ address: '127.0.0.1' }] })('https://local.example/x')).rejects.toThrow(refused)
    // One public address does not excuse a private one beside it.
    await expect(guardedLinkFetch({ fetch, lookup: async () => [...PUBLIC, { address: '192.168.1.10' }] })('https://mixed.example/x')).rejects.toThrow(refused)
    await expect(guardedLinkFetch({ fetch, lookup: async () => [{ address: 'fd00::7' }] })('https://ula.example/x')).rejects.toThrow(refused)
    await expect(guardedLinkFetch({ fetch, lookup: async () => [] })('https://nowhere.example/x')).rejects.toThrow('the host of the link has no address')
    expect(calls).toHaveLength(0)
  })

  it('judges an address written into the link without asking for one', async () => {
    const { fetch, calls } = fakeFetch(JPEG)
    const fetchLink = guardedLinkFetch({
      fetch,
      lookup: async () => {
        throw new Error('an address needs no lookup')
      },
    })
    for (const link of ['https://127.0.0.1/x', 'https://[::1]/x', 'https://169.254.169.254/latest/meta-data', 'https://2130706433/x', 'https://0x7f.1/x', 'https://[::ffff:10.0.0.1]/x']) {
      await expect(fetchLink(link), link).rejects.toThrow('the link points at this machine or a private network')
    }
    expect(calls).toHaveLength(0)
    await fetchLink('https://93.184.215.14/fox.jpg')
    expect(calls).toHaveLength(1)
  })

  it('refuses a file declared larger than the cap without reading it', async () => {
    const { fetch, read } = fakeFetch(new Uint8Array(10), { headers: { 'content-length': '101' }, piece: 1 })
    await expect(guardedLinkFetch({ fetch, lookup: async () => PUBLIC, maxBytes: 100 })('https://cdn.example/big')).rejects.toThrow('the file is too large to be a picture')
    expect(read()).toBeLessThanOrEqual(1)
  })

  it('stops reading a body that grows past the cap, whatever length was declared', async () => {
    const body = new Uint8Array(10_000)
    const { fetch, read } = fakeFetch(body, { headers: { 'content-length': '50' }, piece: 40 })
    await expect(guardedLinkFetch({ fetch, lookup: async () => PUBLIC, maxBytes: 100 })('https://cdn.example/big')).rejects.toThrow('the file is too large to be a picture')
    // Three pieces pass the cap; the rest is never asked for.
    expect(read()).toBeLessThan(400)
    const exact = fakeFetch(new Uint8Array(100), { piece: 40 })
    expect((await guardedLinkFetch({ fetch: exact.fetch, lookup: async () => PUBLIC, maxBytes: 100 })('https://cdn.example/fits')).size).toBe(100)
  })

  it('passes on the answer of a host that has no picture', async () => {
    const { fetch } = fakeFetch(new Uint8Array(0), { status: 404 })
    await expect(guardedLinkFetch({ fetch, lookup: async () => PUBLIC })('https://cdn.example/gone')).rejects.toThrow('HTTP 404')
  })
})

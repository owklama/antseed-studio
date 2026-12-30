import { describe, expect, it } from 'vitest'
import { APP_NOT_FOUND, APP_PATH, MAX_VIDEO_COST_HEADER, PIN_PEER_HEADER, appRequest, findApp, openAppClient } from './appBuyer.ts'
import { MAX_GENERATION_USDC } from './config.ts'

const APP = '0x9999999999999999999999999999999999999999'
const PEER = 'a'.repeat(40)
const MP4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])

interface Call {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

/** The studio's own server with the app behind it: answers from `answer`, and records what was asked. */
function server(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = []
  const fetcher = (async (url: string | URL | Request, init: RequestInit = {}) => {
    const call = { url: String(url), method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string>, body: init.body }
    calls.push(call)
    return answer(call)
  }) as typeof fetch
  return { calls, fetcher }
}

const identities = (list: unknown) => new Response(JSON.stringify({ ok: true, identities: list }), { headers: { 'content-type': 'application/json' } })

describe('finding the Antseed app', () => {
  it("answers the app's own buyer", async () => {
    const { calls, fetcher } = server(() => identities([{ name: 'work', address: '0x' + '1'.repeat(40) }, { name: 'default', address: APP }]))
    expect(await findApp(fetcher)).toEqual({ address: APP })
    expect(calls[0]?.url).toBe(`${APP_PATH}/_antseed/buyer-identities`)
  })

  it('finds none when nothing answers, when the answer is the site itself, or when the app has no buyer of its own', async () => {
    expect(await findApp(server(() => Promise.reject(new TypeError('Failed to fetch'))).fetcher)).toBeNull()
    expect(await findApp(server(() => new Response('{"error":{"code":"antseed_app_unreachable"}}', { status: 502 })).fetcher)).toBeNull()
    expect(await findApp(server(() => new Response('<!doctype html><html></html>', { headers: { 'content-type': 'text/html' } })).fetcher)).toBeNull()
    expect(await findApp(server(() => identities([{ name: 'work', address: APP }])).fetcher)).toBeNull()
    expect(await findApp(server(() => identities([{ name: 'default', address: 'not an address' }])).fetcher)).toBeNull()
  })
})

describe('a request through the app', () => {
  it('names the seller it was priced for, and caps what a video create may cost', async () => {
    const { calls, fetcher } = server(() => new Response('{"queue_id":"job_1"}', { status: 200, headers: { 'content-type': 'application/json', 'x-antseed-video-price-usdc': '162500' } }))
    const response = await appRequest(PEER, { method: 'POST', path: '/api/v1/video/queue', provider: 'venice-video', headers: { 'content-type': 'application/json' }, body: '{"model":"m"}' }, {}, fetcher)
    expect(calls[0]).toMatchObject({
      url: `${APP_PATH}/api/v1/video/queue`,
      method: 'POST',
      body: '{"model":"m"}',
      headers: { 'content-type': 'application/json', [PIN_PEER_HEADER]: PEER, 'x-antseed-provider': 'venice-video', [MAX_VIDEO_COST_HEADER]: MAX_GENERATION_USDC.toString() },
    })
    expect(response.statusCode).toBe(200)
    expect(response.headers['x-antseed-video-price-usdc']).toBe('162500')
    expect(JSON.parse(new TextDecoder().decode(response.body))).toEqual({ queue_id: 'job_1' })
  })

  it('sends no cost cap with a picture or a status check', async () => {
    const { calls, fetcher } = server(() => new Response('{"status":"processing"}', { headers: { 'content-type': 'application/json' } }))
    await appRequest(PEER, { path: '/v1/images/generations', body: '{}' }, {}, fetcher)
    await appRequest(PEER, { path: '/api/v1/video/retrieve', body: '{}' }, {}, fetcher)
    expect(calls.map((call) => MAX_VIDEO_COST_HEADER in call.headers)).toEqual([false, false])
  })

  it('hands a finished video on in pieces and marks it delivered once it arrived whole', async () => {
    const { fetcher } = server(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(MP4.slice(0, 10))
              controller.enqueue(MP4.slice(10))
              controller.close()
            },
          }),
          { headers: { 'content-type': 'video/mp4' } },
        ),
    )
    const pieces: number[] = []
    const response = await appRequest(PEER, { path: '/api/v1/video/retrieve', body: '{}' }, { onChunk: (data) => pieces.push(data.length) }, fetcher)
    expect(pieces).toEqual([10, 6, 0])
    expect(response).toMatchObject({ statusCode: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1' } })
    expect(response.body.length).toBe(0)
  })

  it('fails, and marks nothing delivered, when the app cuts a download off', async () => {
    let sent = false
    const { fetcher } = server(
      () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              if (sent) controller.error(new TypeError('network error'))
              else controller.enqueue(MP4.slice(0, 10))
              sent = true
            },
          }),
          { headers: { 'content-type': 'video/mp4' } },
        ),
    )
    await expect(appRequest(PEER, { path: '/api/v1/video/retrieve', body: '{}' }, {}, fetcher)).rejects.toThrow('cut off after 10 bytes')
  })

  it('fails when fewer bytes arrive than the app said it would send', async () => {
    const { fetcher } = server(() => new Response(MP4, { headers: { 'content-type': 'video/mp4', 'content-length': '999' } }))
    await expect(appRequest(PEER, { path: '/api/v1/video/retrieve', body: '{}' }, {}, fetcher)).rejects.toThrow('ended early, at 16 of 999 bytes')
  })

  it('says the app did not answer when the request cannot be made', async () => {
    const { fetcher } = server(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(appRequest(PEER, { path: '/v1/images/generations', body: '{}' }, {}, fetcher)).rejects.toThrow('The Antseed app on this computer did not answer')
  })
})

describe('the app as the buyer', () => {
  it('lists sellers the way the studio does, and pins each request to its seller', async () => {
    const { calls, fetcher } = server((call) => (call.url.endsWith('/buyer-identities') ? identities([{ name: 'default', address: APP }]) : new Response('{}', { headers: { 'content-type': 'application/json' } })))
    const sellers = [{ peerId: PEER, providers: [] }] as never[]
    const client = await openAppClient(async () => sellers, fetcher)
    expect(await client.sellers()).toBe(sellers)
    const session = await client.connect({ peerId: PEER } as never)
    await session.request({ path: '/v1/images/generations', body: '{}' })
    expect(calls.at(-1)?.headers[PIN_PEER_HEADER]).toBe(PEER)
  })

  it('does not open without the app', async () => {
    const { fetcher } = server(() => new Response('', { status: 502 }))
    await expect(openAppClient(async () => [], fetcher)).rejects.toThrow(APP_NOT_FOUND)
  })
})

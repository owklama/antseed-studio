import { createServer, request, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_PORT, appForwarder, appPort } from './appForwarder.ts'

const PEER = 'ab'.repeat(20)
const open: Server[] = []

afterEach(async () => {
  await Promise.all(
    open.splice(0).map((server) => {
      server.closeAllConnections()
      return new Promise((done) => server.close(done))
    }),
  )
})

async function listen(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<number> {
  const server = createServer(handler)
  open.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

/** A port nothing listens on: one that was just given out and handed back. */
async function closedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  await new Promise((done) => server.close(done))
  return port
}

interface Seen {
  method: string
  url: string
  headers: IncomingHttpHeaders
  body: string
}

/** A pretend Antseed app that records what reaches it, with the forwarder in front on a port of its own, as the studio's server has it. */
async function setup(app?: (req: IncomingMessage, res: ServerResponse, body: string) => void) {
  const seen: Seen[] = []
  const appAt = await listen((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (piece: string) => (body += piece))
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body })
      if (app) app(req, res, body)
      else res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true', 'x-antseed-video-price-usdc': '250000' }).end('{"id":"job-1"}')
    })
  })
  const studioAt = await listen(appForwarder(appAt))
  return { seen, studioAt, origin: `http://127.0.0.1:${studioAt}` }
}

interface Answer {
  status: number
  headers: IncomingHttpHeaders
  body: string
}

/** One request to the forwarder with exactly these headers, as a browser or any other program on this computer could send it. */
function ask(port: number, { method = 'GET', path = '/v1/videos', headers = {}, body }: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, method, path, headers, agent: false }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (piece: string) => (text += piece))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }))
      res.on('error', reject)
    })
    sent.on('error', reject)
    sent.end(body)
  })
}

describe('what the studio page sends reaches the app', () => {
  it('forwards a read from the page, path and query whole', async () => {
    const t = await setup()
    const answer = await ask(t.studioAt, { path: '/_antseed/buyer-identities?x=1', headers: { 'sec-fetch-site': 'same-origin' } })
    expect(answer).toMatchObject({ status: 200, body: '{"id":"job-1"}' })
    expect(t.seen).toMatchObject([{ method: 'GET', url: '/_antseed/buyer-identities?x=1' }])
  })

  it('forwards a create with its body, the pinned seller, the cost limit and the page’s own origin', async () => {
    const t = await setup()
    const body = JSON.stringify({ model: 'm', prompt: 'a red kite' })
    const answer = await ask(t.studioAt, {
      method: 'POST',
      body,
      headers: { origin: t.origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'x-antseed-pin-peer': PEER, 'x-antseed-max-video-usdc': '5000000', 'x-antseed-provider': 'venice' },
    })
    expect(answer.status).toBe(200)
    expect(answer.headers['x-antseed-video-price-usdc']).toBe('250000')
    expect(t.seen).toHaveLength(1)
    expect(t.seen[0]).toMatchObject({ method: 'POST', url: '/v1/videos', body })
    expect(t.seen[0].headers).toMatchObject({ origin: t.origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'x-antseed-pin-peer': PEER, 'x-antseed-max-video-usdc': '5000000', 'x-antseed-provider': 'venice' })
  })

  it('takes the page’s origin over https as its own too', async () => {
    const t = await setup()
    expect((await ask(t.studioAt, { method: 'POST', body: '{}', headers: { origin: t.origin.replace('http:', 'https:') } })).status).toBe(200)
  })

  it('passes the app’s own refusal on as it is', async () => {
    const t = await setup((_req, res) => void res.writeHead(402, { 'content-type': 'application/json' }).end('{"error":"no funds"}'))
    expect(await ask(t.studioAt, { method: 'POST', body: '{}' })).toMatchObject({ status: 402, body: '{"error":"no funds"}' })
  })

  it('keeps cookies and credentials of this origin from the app', async () => {
    const t = await setup()
    await ask(t.studioAt, { headers: { cookie: 'session=1', authorization: 'Bearer secret', 'x-antseed-pin-peer': PEER } })
    expect(t.seen).toHaveLength(1)
    expect(t.seen[0].headers).not.toHaveProperty('cookie')
    expect(t.seen[0].headers).not.toHaveProperty('authorization')
    expect(t.seen[0].headers['x-antseed-pin-peer']).toBe(PEER)
  })
})

describe('nobody but the studio page reaches the app', () => {
  it.each([['another page on this computer', 'http://localhost:3000'], ['a page on the web', 'https://example.com'], ['a page with no origin of its own', 'null']])('refuses %s, and the app never hears of it', async (_who, origin) => {
    const t = await setup()
    for (const method of ['GET', 'POST']) {
      const answer = await ask(t.studioAt, { method, headers: { origin }, body: method === 'POST' ? '{}' : undefined })
      expect(answer).toMatchObject({ status: 403, body: '{"error":{"code":"not_this_page"}}' })
      expect(answer.headers).not.toHaveProperty('access-control-allow-origin')
    }
    expect(t.seen).toEqual([])
  })

  it.each(['cross-site', 'same-site'])('refuses a request the browser marks %s', async (site) => {
    const t = await setup()
    expect((await ask(t.studioAt, { headers: { 'sec-fetch-site': site } })).status).toBe(403)
    // Even with the page's own origin written on it.
    expect((await ask(t.studioAt, { method: 'POST', body: '{}', headers: { origin: t.origin, 'sec-fetch-site': site } })).status).toBe(403)
    expect(t.seen).toEqual([])
  })

  it.each(['DELETE', 'PUT', 'PATCH', 'HEAD'])('refuses %s', async (method) => {
    const t = await setup()
    const answer = await ask(t.studioAt, { method, headers: { origin: t.origin } })
    expect(answer.status).toBe(405)
    expect(answer.headers.allow).toBe('GET, POST')
    expect(t.seen).toEqual([])
  })

  it('gives a preflight no permission', async () => {
    const t = await setup()
    for (const origin of [t.origin, 'http://localhost:3000']) {
      const answer = await ask(t.studioAt, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-antseed-pin-peer' } })
      expect(answer.status).toBeGreaterThanOrEqual(400)
      expect(Object.keys(answer.headers).filter((name) => name.startsWith('access-control-'))).toEqual([])
    }
    expect(t.seen).toEqual([])
  })

  it('lets no other page read an answer, whatever the app or the server before it says', async () => {
    const t = await setup()
    const answer = await ask(t.studioAt, { headers: { 'sec-fetch-site': 'same-origin' } })
    expect(answer.status).toBe(200)
    expect(Object.keys(answer.headers).filter((name) => name.startsWith('access-control-'))).toEqual([])

    const forward = appForwarder(await closedPort())
    const behind = await listen((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3000')
      forward(req, res)
    })
    const refused = await ask(behind, { headers: { origin: 'http://localhost:3000' } })
    expect(refused.status).toBe(403)
    expect(refused.headers).not.toHaveProperty('access-control-allow-origin')
  })
})

describe('an app that is not there, and one that goes away', () => {
  it('says the app is unreachable when nothing listens on its port', async () => {
    const studioAt = await listen(appForwarder(await closedPort()))
    for (const method of ['GET', 'POST']) {
      const answer = await ask(studioAt, { method, body: method === 'POST' ? '{}' : undefined })
      expect(answer).toMatchObject({ status: 502, body: '{"error":{"code":"antseed_app_unreachable"}}' })
      expect(answer.headers['cache-control']).toBe('no-store')
    }
  })

  it('gives no answer at all when the app took a create and then dropped the connection: it may have been paid for', async () => {
    const t = await setup((req) => void req.socket.destroy())
    await expect(ask(t.studioAt, { method: 'POST', body: '{"model":"m"}', headers: { origin: t.origin, 'x-antseed-pin-peer': PEER } })).rejects.toThrow(/socket hang up|ECONNRESET/)
    expect(t.seen).toMatchObject([{ method: 'POST', body: '{"model":"m"}' }])
  })

  it('cuts a download off for the page when the app cuts it off', async () => {
    const t = await setup((req, res) => {
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': '1000' })
      res.write('half', () => req.socket.destroy())
    })
    await expect(ask(t.studioAt, { path: '/v1/videos/job-1/content' })).rejects.toThrow()
  })
})

describe('the port in ANTSEED_APP_PORT', () => {
  it('is used when it is a port', () => {
    expect(appPort('1')).toBe(1)
    expect(appPort('9000')).toBe(9000)
    expect(appPort('65535')).toBe(65535)
  })

  it.each([undefined, '', '0', '65536', '99999', '123456', '-1', '80.5', 'abc', ' 8377'])('falls back to the usual port for %j', (value) => {
    expect(appPort(value)).toBe(DEFAULT_APP_PORT)
  })
})

/**
 * The request handler behind `/antseed-app/*` on the studio's own server (see
 * `vite.config.ts`): it hands a request from the studio page to the Antseed
 * app on this computer. The app pays for what it is asked, so everything here
 * leans towards refusing.
 */
import { request, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http'

/** The Antseed app's buyer port when `ANTSEED_APP_PORT` names no other. */
export const DEFAULT_APP_PORT = 8377

/** The port in `ANTSEED_APP_PORT`, or the usual one for anything that is not a port: a number `http.request` refuses would fail every call. */
export function appPort(value: string | undefined): number {
  if (!/^\d{1,5}$/.test(value ?? '')) return DEFAULT_APP_PORT
  const port = Number(value)
  return port >= 1 && port <= 65535 ? port : DEFAULT_APP_PORT
}

/** What the studio page sends: a read to find the app or fetch a job, a post to create one. */
const METHODS = new Set(['GET', 'POST'])
/** Never handed to the app: they belong to whatever else is served from this origin, and the app reads neither. */
const KEPT_BACK = new Set(['cookie', 'authorization'])

function refuse(res: ServerResponse, status: number, code: string, headers: OutgoingHttpHeaders = {}): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }).end(JSON.stringify({ error: { code } }))
}

/** Why a request may not go to the app, or null when it may. */
function refusal(req: IncomingMessage): { status: number; code: string; headers?: OutgoingHttpHeaders } | null {
  // Only this computer may ask, even when the server is opened to the network (`--host`).
  const from = req.socket.remoteAddress ?? ''
  if (!(from === '::1' || from.startsWith('127.') || from.startsWith('::ffff:127.'))) return { status: 403, code: 'not_this_computer' }
  // Only the studio page may ask. A browser names the asking page in `Origin` on every post and every cross-origin read, and in `Sec-Fetch-Site` on all of them; another page on this computer, or on the web, is told no before the app hears of it.
  const origin = req.headers.origin
  const host = req.headers.host ?? ''
  if (origin !== undefined && !(host && (origin === `http://${host}` || origin === `https://${host}`))) return { status: 403, code: 'not_this_page' }
  const site = req.headers['sec-fetch-site']
  if (site === 'cross-site' || site === 'same-site') return { status: 403, code: 'not_this_page' }
  // That covers a preflight too (`OPTIONS`): it is answered without the permission a browser looks for.
  if (!METHODS.has(req.method ?? '')) return { status: 405, code: 'method_not_allowed', headers: { allow: 'GET, POST' } }
  return null
}

/**
 * Forwards a request to the app on `port`. The browser's `Host`, `Origin` and
 * `Sec-Fetch-*` headers go through untouched, so the app's own rule still
 * decides who may spend. With no app running the answer is a quiet 502, which
 * is how the page learns there is none.
 */
export function appForwarder(port: number): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    // No other page is given leave to read an answer from here, whatever was set before this ran.
    for (const name of res.getHeaderNames()) if (name.startsWith('access-control-')) res.removeHeader(name)
    const no = refusal(req)
    if (no) {
      refuse(res, no.status, no.code, no.headers)
      return
    }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([name]) => !KEPT_BACK.has(name)))
    // A connection of its own for each request (`agent: false`), so "never connected" below is about this request and not about a connection kept from an earlier one.
    const upstream = request({ host: '127.0.0.1', port, method: req.method, path: req.url || '/', headers, agent: false }, (answer) => {
      const answered = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !name.startsWith('access-control-')))
      res.writeHead(answer.statusCode ?? 502, answered)
      answer.pipe(res)
      // A download the app cuts off is cut off for the page too, never ended as if it were whole.
      answer.on('error', () => res.destroy())
      answer.on('aborted', () => res.destroy())
    })
    let connected = false
    upstream.on('socket', (socket) => socket.once('connect', () => (connected = true)))
    upstream.on('error', () => {
      // "No app" is said only when no connection was ever made, so the app cannot have seen the request. Once it was, the app may have taken a create and paid for it before it went away: the page gets no answer at all, which it treats as "a job may have started", never as a refusal.
      if (connected || res.headersSent) res.destroy()
      else refuse(res, 502, 'antseed_app_unreachable')
    })
    res.on('close', () => upstream.destroy())
    req.pipe(upstream)
  }
}

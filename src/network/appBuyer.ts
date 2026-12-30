/**
 * The Antseed app on this computer as the buyer: requests go to the app's own
 * local port and the app pays for them from its deposit, with its own key. The
 * studio holds no key for that deposit and signs nothing; it only says which
 * seller, which model and the most a video may cost.
 *
 * How the page reaches the app. The app's port answers pages only on its
 * control paths, so a page cannot call its request paths across origins. The
 * studio's own server on this computer (`pnpm dev`, `pnpm preview`) forwards
 * `APP_PATH` to it instead (see `vite.config.ts`), which makes the call a
 * same-origin one. The forward keeps the browser's `Origin` and `Sec-Fetch-*`
 * headers, so the app's own rule still decides who may spend: a page on this
 * computer, and nobody else. A studio served from anywhere else has no such
 * path, finds no app, and never offers this way of paying.
 *
 * What differs from a seller session, and is made the same here:
 * - a finished video arrives as a plain MP4 body. The app ends that body
 *   cleanly only for a file it accepted (and paid for) as the delivery, and
 *   cuts the connection otherwise, so a body read to its end is marked with
 *   the SDK's delivered header and a cut one fails like any dropped download;
 * - a job is fetched by the buyer that made it, so the app finds the seller
 *   for a retrieve itself.
 */
import { VIDEO_DELIVERED_HEADER, type RequestInput, type SellerSummary, type SerializedHttpResponse } from '@antseed/web-sdk'
import { MAX_GENERATION_USDC } from './config.ts'
import { VIDEO_PROTOCOL_TRAITS } from './protocols.ts'

/** Where the studio's own server forwards to the Antseed app. */
export const APP_PATH = '/antseed-app'

/** The app's request header that names the one seller to use. */
export const PIN_PEER_HEADER = 'x-antseed-pin-peer'
/** The app's request header for the most a video create may cost, in USDC base units. It can only lower the app's own limit. */
export const MAX_VIDEO_COST_HEADER = 'x-antseed-max-video-usdc'

export interface AppBuyer {
  /** The address the app's deposit is kept under. */
  address: string
}

type Fetcher = typeof fetch

const ADDRESS = /^0x[0-9a-fA-F]{40}$/
const CREATE_PATHS = new Set(Object.values(VIDEO_PROTOCOL_TRAITS).map((traits) => traits.createPath))

/**
 * The Antseed app running on this computer, or null when there is none to
 * reach (not running, or this studio is not served from this computer). Never
 * throws: no app is an ordinary answer.
 */
export async function findApp(fetcher: Fetcher = fetch, timeoutMs = 3_000): Promise<AppBuyer | null> {
  try {
    const response = await fetcher(`${APP_PATH}/_antseed/buyer-identities`, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' })
    if (!response.ok) return null
    const body = (await response.json()) as { identities?: unknown }
    if (!Array.isArray(body.identities)) return null
    const identities = body.identities.filter((entry): entry is { name: string; address: string } => {
      const identity = entry as { name?: unknown; address?: unknown } | null
      return typeof identity?.name === 'string' && typeof identity.address === 'string' && ADDRESS.test(identity.address)
    })
    // The app's own buyer, the one every request without a named identity is paid by.
    const main = identities.find((identity) => identity.name === 'default') ?? null
    return main ? { address: main.address } : null
  } catch {
    return null
  }
}

function responseHeaders(response: Response): Record<string, string> {
  const headers: Record<string, string> = {}
  response.headers.forEach((value, name) => {
    headers[name.toLowerCase()] = value
  })
  return headers
}

function appError(cause: unknown): Error {
  const message = cause instanceof Error ? cause.message : String(cause)
  if (/Failed to fetch|NetworkError|Load failed|ECONNREFUSED|fetch failed/i.test(message)) {
    return new Error('The Antseed app on this computer did not answer. Check that it is running.', { cause })
  }
  return cause instanceof Error ? cause : new Error(message)
}

/** One request through the app, pinned to `peerId`, answered in the shape a seller session answers in. */
export async function appRequest(peerId: string, input: RequestInput, callbacks: { onChunk?: (data: Uint8Array, done: boolean) => void } = {}, fetcher: Fetcher = fetch): Promise<SerializedHttpResponse> {
  const path = input.path.split('?')[0] ?? input.path
  const headers: Record<string, string> = {
    ...input.headers,
    [PIN_PEER_HEADER]: peerId,
    ...(input.provider ? { 'x-antseed-provider': input.provider } : {}),
    ...(CREATE_PATHS.has(path) ? { [MAX_VIDEO_COST_HEADER]: MAX_GENERATION_USDC.toString() } : {}),
  }
  let response: Response
  try {
    response = await fetcher(`${APP_PATH}${input.path}`, { method: input.method ?? 'POST', headers, body: input.body as BodyInit | undefined, cache: 'no-store' })
  } catch (cause) {
    throw appError(cause)
  }
  const answer = { requestId: crypto.randomUUID(), statusCode: response.status, headers: responseHeaders(response) }
  const isVideo = response.status === 200 && (answer.headers['content-type'] ?? '').trim().toLowerCase().startsWith('video/mp4')
  if (!isVideo || !response.body) {
    return { ...answer, body: new Uint8Array(await response.arrayBuffer()) }
  }
  // A finished video: handed on piece by piece, as a seller session does, and never kept twice in memory.
  const reader = response.body.getReader()
  let received = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.length === 0) continue
      received += value.length
      callbacks.onChunk?.(value, false)
    }
  } catch (cause) {
    // The app cuts the connection on a file it did not accept as the delivery: nothing was charged for it.
    throw new Error(`The download through the Antseed app was cut off after ${received} bytes`, { cause })
  }
  const length = answer.headers['content-length']
  if (length !== undefined && Number(length) !== received) throw new Error(`The download through the Antseed app ended early, at ${received} of ${length} bytes`)
  callbacks.onChunk?.(new Uint8Array(0), true)
  return { ...answer, headers: { ...answer.headers, [VIDEO_DELIVERED_HEADER]: '1' }, body: new Uint8Array(0) }
}

export interface AppClient {
  sellers(): Promise<SellerSummary[]>
  connect(seller: SellerSummary): Promise<{ request(input: RequestInput, callbacks?: { onChunk?: (data: Uint8Array, done: boolean) => void }): Promise<SerializedHttpResponse> }>
  close(): void
}

/**
 * The app as the studio's buyer. Sellers and prices are read the way the
 * studio always reads them (`listSellers`), so the button shows the same
 * offer either way; each request is then pinned to the seller it was priced
 * for. Throws when the app is not there.
 */
export async function openAppClient(listSellers: () => Promise<SellerSummary[]>, fetcher: Fetcher = fetch): Promise<AppClient> {
  if (!(await findApp(fetcher))) throw new Error(APP_NOT_FOUND)
  return {
    sellers: listSellers,
    connect: async (seller) => ({ request: (input, callbacks) => appRequest(seller.peerId, input, callbacks, fetcher) }),
    close: () => {},
  }
}

export const APP_NOT_FOUND = 'The Antseed app is not running on this computer. Start it, or pay from the studio balance.'

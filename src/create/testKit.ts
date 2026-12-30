/** Stand-ins for the browser, the library and the network, shared by the tests of `src/create` and of the pages. Not used by the app. */
import type { RequestInput, SellerSummary, SerializedHttpResponse } from '@antseed/web-sdk'
import { connectLibrary, createLibrary, memoryBackend, type Library } from '../library'
import { resetLibraryForTests } from '../library/store'
import type { KeyValueStore } from '../network/buyerKey'
import { SAMPLE_SELLERS } from '../network/fixtures/generationSellers'
import type { AccountFacts } from './backend'
import type { LiveFacts } from './compose'
import { liveBackend, type LiveBackendDeps } from './liveBackend'
import { memoryNotes, type CreateNotes } from './notes'
import { publicBackend } from './publicBackend'
import { createCreateStore, type CreateDeps } from './store'

export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46])
export const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])
export const POSTER = 'data:image/jpeg;base64,POSTER'

export const FUNDED: AccountFacts = { networkReachable: true, freeDepositUsdc: 1_000_000n }
export const NO_WALLET: LiveFacts = { blocker: 'no-wallet', blockerText: 'Connect a wallet to make real edits.' }

export function memoryStore(): KeyValueStore & { keys(): string[] } {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    keys: () => [...items.keys()],
  }
}

export const json = (statusCode: number, body: unknown, headers: Record<string, string> = {}): SerializedHttpResponse => ({
  requestId: 'r',
  statusCode,
  headers: { 'content-type': 'application/json', ...headers },
  body: new TextEncoder().encode(JSON.stringify(body)),
})

/** A picture answer. Give each its own bytes when the test stores more than one, as real pictures differ. */
export const pictureAnswer = (bytes: Uint8Array = JPEG) => json(200, { data: [{ b64_json: btoa(String.fromCharCode(...bytes)) }] })

export type Answer = SerializedHttpResponse | Error | { stream: Uint8Array; response: SerializedHttpResponse }

/** A seller session that answers from a list and records what it was sent. */
export function fakeSession(answers: Answer[]) {
  const sent: RequestInput[] = []
  return {
    sent,
    answers,
    async request(request: RequestInput, callbacks?: { onChunk?: (data: Uint8Array, done: boolean) => void }): Promise<SerializedHttpResponse> {
      sent.push(request)
      const next = answers.shift()
      if (!next) throw new Error('no more answers')
      if (next instanceof Error) throw next
      if ('stream' in next) {
        callbacks?.onChunk?.(next.stream, false)
        return next.response
      }
      return next
    },
  }
}

export const delivered = (bytes: Uint8Array = MP4): Answer => ({
  stream: bytes,
  response: { requestId: 'r', statusCode: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1' }, body: new Uint8Array(0) },
})

/**
 * A library in memory, shown through `useLibrary` like the real one. Ids count
 * up (`asset_1`). `files.failNextWrite()` makes the next store fail, as a full
 * disk would. Connecting it replaces whichever library a test connected before.
 */
export function testLibrary(): { library: Library; files: ReturnType<typeof memoryBackend> } {
  let ids = 0
  let clock = 5_000_000
  let addresses = 0
  const files = memoryBackend()
  // Also forgets the "in use" checks earlier stores registered, so one test's composer cannot hold another's files.
  resetLibraryForTests()
  const library = connectLibrary(
    createLibrary({
      backend: files,
      describe: async (_blob, kind) => (kind === 'image' ? { width: 640, height: 480, duration: null, poster: POSTER } : { width: 1280, height: 720, duration: 5, poster: POSTER }),
      newId: () => `asset_${++ids}`,
      now: () => (clock += 1000),
      urls: { create: () => `blob:library/${++addresses}`, revoke: () => {} },
      storage: undefined,
    }),
  )
  return { library, files }
}

export interface KitOptions {
  /** What the fake seller answers, in order. */
  answers?: Answer[]
  account?: AccountFacts
  /** False to start as the app does: on the public, read-only backend, with no wallet. Default: a buyer is attached. */
  connected?: boolean
  /** Where the video job is remembered. Hand the same one to a second store to act out a reload. */
  jobs?: ReturnType<typeof memoryStore>
  notes?: CreateNotes
  sleep?: LiveBackendDeps['sleep']
  sellers?: () => Promise<SellerSummary[]>
  /** Where the "Show adult models" switch is remembered. */
  prefs?: ReturnType<typeof memoryStore>
  /** A stand-in for putting a source video's sound back on a result. Left out, results are kept as they arrive. */
  restoreSound?: CreateDeps['restoreSound']
  /** Keep the library a test already connected, instead of a fresh one. */
  library?: ReturnType<typeof testLibrary>
}

/**
 * A store with instant, in-memory everything: the made-up sellers as the
 * network, one fake session as every seller, a memory library. Entry ids count
 * up (`item_1`), the clock ticks one second per reading.
 */
export function testStore(options: KitOptions = {}) {
  let ids = 0
  let clock = 1_000_000
  const { library, files } = options.library ?? testLibrary()
  const jobs = options.jobs ?? memoryStore()
  const notes = options.notes ?? memoryNotes()
  const prefs = options.prefs ?? memoryStore()
  const session = fakeSession(options.answers ?? [])
  const reached: string[] = []
  const account = { now: options.account ?? FUNDED }
  const sellers = options.sellers ?? (async () => SAMPLE_SELLERS)
  const liveDeps: LiveBackendDeps = {
    sellers,
    connect: async (seller) => {
      reached.push(seller.peerId)
      return session
    },
    account: () => account.now,
    store: jobs,
    sleep: options.sleep ?? (async () => {}),
  }
  const backends = { open: publicBackend({ sellers, store: jobs }), live: liveBackend(liveDeps) }
  const facts: LiveFacts = options.connected === false ? { ...NO_WALLET } : { blocker: null, blockerText: null }
  const asked = { connect: 0, fund: [] as bigint[] }
  const urls: string[] = []
  const revoked: string[] = []
  const deps: CreateDeps = {
    backend: options.connected === false ? backends.open : backends.live,
    notes,
    now: () => (clock += 1000),
    newId: () => `item_${++ids}`,
    url: {
      create: () => {
        const address = `blob:test/${urls.length + 1}`
        urls.push(address)
        return address
      },
      revoke: (address) => void revoked.push(address),
    },
    describe: async (_blob, kind) => (kind === 'image' ? { width: 1024, height: 1024, duration: null, poster: POSTER } : { width: 1280, height: 720, duration: 5, poster: POSTER }),
    toDataUrl: async (blob) => `data:${blob.type};base64,AAAA`,
    // A stand-in for `media.ts`: every video is 6 s and every sound 4 s, and a file named in its type as broken is refused.
    readClip: async (blob) => {
      if (blob.type !== 'video/mp4') throw new Error('That file could not be read as a video. Use an MP4 with H.264 video.')
      return { file: blob, seconds: 6, width: 1280, height: 720 }
    },
    readSound: async (blob) => {
      if (!/^audio\/(mpeg|wav)$/.test(blob.type)) throw new Error('The sound must be an MP3 or WAV file. Sellers measure no other kind.')
      return { file: blob, seconds: 4 }
    },
    ...(options.restoreSound ? { restoreSound: options.restoreSound } : {}),
    live: () => facts,
    prefs,
    ask: { connect: () => void (asked.connect += 1), fund: (shortBy) => void asked.fund.push(shortBy) },
  }
  const store = createCreateStore(deps)
  return { store, state: () => store.getState(), deps, library, files, jobs, notes, prefs, session, reached, account, backends, liveDeps, facts, asked, urls, revoked }
}

/** Let every promise already queued run. */
export async function settle(turns = 20): Promise<void> {
  for (let turn = 0; turn < turns; turn++) await new Promise<void>((resolve) => setTimeout(resolve, 0))
}

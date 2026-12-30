import type { RequestInput, SerializedHttpResponse } from '@antseed/web-sdk'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserVault, type KeyValueStore } from '../network/buyerKey.ts'
import { GENERATION_JOB_KEYS } from '../network/videoGen.ts'
import { loadJob, unansweredCreate, type EditSession } from '../network/videoEdit.ts'
import type { BuyerAccount } from '../network/wallet.ts'
import type { NewAsset } from '../library'
import { TOOLS } from '../studio/catalog'
import { useStudio } from '../studio/store'
import type { Clip, EditRequest } from '../studio/types'
import { SourceRefusedError } from './prepare.ts'
import type { AssetPort } from './assets.ts'
import { openResultStore, type ResultStore } from './results.ts'
import { layerStatusText } from './selectors.ts'
import { planSource } from './sourcePlan.ts'
import { APP_SEEN_STORAGE, LIVE_JOB_KEYS, OtherTabError, PAY_FROM_STORAGE, createLiveStore, type LiveClient, type LiveDeps, type LiveState } from './store.ts'
import { liveLayer } from './testLayer.ts'
import { PROMPT_OFFER_ID, UPSCALE_OFFER_ID, TEST_SELLERS, sellersWithReferenceModel } from './testOffers.ts'
import type { WalletAccount, WalletPort } from './walletPort.ts'

const WALLET = '0x1111111111111111111111111111111111111111'
const ON_BASE: WalletAccount = { status: 'connected', address: WALLET, chainId: 8453, walletName: 'Test Wallet' }
const ON_MAINNET: WalletAccount = { ...ON_BASE, chainId: 1 }
const OFF: WalletAccount = { status: 'disconnected', address: null, chainId: null, walletName: null }
const CLIP: Clip = { id: 'clip_test', name: 'test.mp4', url: 'blob:test-original', duration: 27.58, width: 1280, height: 720, thumbnails: [] }
const MP4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])
const PROVIDER = { request: async () => null }

function memoryStore(): KeyValueStore & { entries: Map<string, string> } {
  const entries = new Map<string, string>()
  return { entries, getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => void entries.set(key, value), removeItem: (key) => void entries.delete(key) }
}

function json(statusCode: number, body: unknown, headers: Record<string, string> = {}): SerializedHttpResponse {
  return { requestId: 'r', statusCode, headers: { 'content-type': 'application/json', ...headers }, body: new TextEncoder().encode(JSON.stringify(body)) }
}

type Step = SerializedHttpResponse | Error | { stream: Uint8Array[] } | { hold: Promise<void>; then: Step } | { run: () => void; then: Step }

/** A seller that plays back `steps` in order and records what it was sent. */
function fakeSeller(steps: Step[]): EditSession & { sent: RequestInput[]; steps: Step[] } {
  const sent: RequestInput[] = []
  async function play(step: Step | undefined, callbacks?: { onChunk?: (data: Uint8Array, done: boolean) => void }): Promise<SerializedHttpResponse> {
    if (!step) throw new Error('no more answers scripted')
    if (step instanceof Error) throw step
    if ('hold' in step) {
      await step.hold
      return play(step.then, callbacks)
    }
    if ('run' in step) {
      step.run()
      return play(step.then, callbacks)
    }
    if ('stream' in step) {
      step.stream.forEach((chunk, index) => callbacks?.onChunk?.(chunk, index === step.stream.length - 1))
      return { requestId: 'r', statusCode: 200, headers: { 'content-type': 'video/mp4', 'x-antseed-video-delivered': '1' }, body: new Uint8Array(0) }
    }
    return step
  }
  return { sent, steps, request: (input, callbacks) => (sent.push(input), play(steps.shift(), callbacks)) }
}

const accepted = (price = '162500') => json(200, { queue_id: 'job_123' }, { 'x-antseed-video-price-usdc': price })
const working = () => json(200, { status: 'PROCESSING' })
const delivery = (): Step => ({ stream: [MP4] })

/** The asset library as the editor sees it, kept in memory. It outlives a page load, as the real one does. */
function fakeLibrary() {
  const files = new Map<string, NewAsset>()
  const listeners = new Set<(ids: ReadonlySet<string>) => void>()
  const checks = new Set<(id: string) => boolean>()
  let made = 0
  let failure: Error | null = null
  const port: AssetPort = {
    async add(input) {
      if (failure) throw failure
      const id = `asset_${++made}`
      files.set(id, input)
      return { id }
    },
    url: async (id) => (files.has(id) ? `blob:asset/${id}` : null),
    bytes: async (id) => files.get(id)?.blob ?? null,
    provideInUse(check) {
      checks.add(check)
      return () => void checks.delete(check)
    },
    async watch(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
  return {
    port,
    files,
    /** Every later `add` fails with this, until it is set back to null. */
    failWith: (error: Error | null) => void (failure = error),
    /** What the Assets page asks before deleting a file. */
    inUse: (id: string) => [...checks].some((check) => check(id)),
    /** The user deletes a file in the Assets page. */
    remove(id: string) {
      files.delete(id)
      for (const listener of listeners) listener(new Set(files.keys()))
    },
  }
}

interface World {
  keyStore: ReturnType<typeof memoryStore>
  disk: IDBFactory
  library: ReturnType<typeof fakeLibrary>
}

interface Harness {
  live: () => LiveState
  seller: ReturnType<typeof fakeSeller>
  results: ResultStore
  keyStore: World['keyStore']
  wallet: { set(account: WalletAccount): void }
  library: World['library']
  calls: { openClient: number; prepare: number; chain: string[]; connects: number; lists: number }
  account: BuyerAccount
  deps: LiveDeps
  /** The open buyer as app code gets it (`liveClient()` in index.ts). */
  buyerClient: () => LiveClient | null
  /** Pretends the buyer's key signed a payment authorization. */
  sign(): void
  /** The page goes away, as on a reload: it stops listening and lets go of the buyer. */
  close(): void
}

const pages: Harness[] = []

/** One page load: a fresh store over a world (storage) that may be shared with an earlier load. */
function load(
  world: World,
  options: {
    steps?: Step[]
    account?: WalletAccount
    openClient?: LiveDeps['openClient']
    sellers?: () => Promise<typeof TEST_SELLERS>
    prepare?: LiveDeps['prepare']
    free?: bigint
    /** False for a buyer that cannot tell what its key signed. */
    countsSignatures?: boolean
    measure?: LiveDeps['measure']
    restoreSound?: LiveDeps['restoreSound']
    chain?: Partial<LiveDeps['chain']>
    app?: LiveDeps['app']
  } = {},
): Harness {
  let current = options.account ?? OFF
  let listener: ((account: WalletAccount) => void) | null = null
  const port: WalletPort = {
    account: () => current,
    watch: (next) => {
      listener = next
      return () => {
        listener = null
      }
    },
    switchToBase: async () => {
      current = { ...current, chainId: 8453 }
      listener?.(current)
    },
    disconnect: async () => {
      current = OFF
      listener?.(current)
    },
    provider: async () => PROVIDER,
  }
  const seller = fakeSeller(options.steps ?? [])
  const results = openResultStore(world.disk)
  const calls: Harness['calls'] = { openClient: 0, prepare: 0, chain: [], connects: 0, lists: 0 }
  let signatures = 0
  const sellers = options.sellers ?? (async () => TEST_SELLERS)
  const account: BuyerAccount = { available: options.free ?? 840_750n, reserved: 159_250n, operator: WALLET, operatorNonce: 1n, creditLimit: 500_000_000n, minFirstDeposit: 1_000_000n }
  const sent = (name: string) => async () => (calls.chain.push(name), { hash: `0x${name}` })
  const deps: LiveDeps = {
    wallet: port,
    keyStore: world.keyStore,
    openClient:
      options.openClient ??
      (async () => {
        calls.openClient += 1
        return {
          sellers,
          connect: async () => ((calls.connects += 1), seller),
          close: () => {},
          ...(options.countsSignatures === false ? {} : { paymentSignatures: () => signatures }),
        }
      }),
    listSellers: async () => ((calls.lists += 1), sellers()),
    ...(options.app ? { app: options.app } : {}),
    chain: {
      readBuyerAccount: async () => account,
      readWalletBalances: async () => ({ usdc: 880_000n, eth: 1_030_000_000_000_000n, allowance: 0n }),
      setOperator: sent('setOperator'),
      approveDeposit: async (_wallet, amount) => (calls.chain.push(`approve ${amount}`), { hash: '0xapprove' }),
      depositFor: async (_buyer, _wallet, amount) => (calls.chain.push(`deposit ${amount}`), { hash: '0xdeposit' }),
      withdrawTo: async (_buyer, _wallet, amount) => (calls.chain.push(`withdraw ${amount}`), { hash: '0xwithdraw' }),
      ...options.chain,
    },
    errorText: (cause) => (cause instanceof Error ? cause.message : 'The wallet returned an error'),
    results,
    assets: world.library.port,
    measure: options.measure ?? (async () => ({ width: 832, height: 480 })),
    ...(options.restoreSound ? { restoreSound: options.restoreSound } : {}),
    loadOriginal: async (clip) => new Blob([new TextEncoder().encode(`original of ${clip.url}`)]),
    prepare:
      options.prepare ??
      (async (_original, range, { onProgress }) => {
        calls.prepare += 1
        onProgress?.(1)
        const plan = planSource({ width: 1280, height: 720, frameRate: 24 }, range)
        const facts = { container: 'MP4', videoCodec: 'avc', videoTracks: 1, audioTracks: 0, width: 1280, height: 720, frames: plan.frames, duration: plan.seconds, firstTimestamp: 0, constantFrameRate: true, frameDuration: 1 / 24, bytes: 16 }
        return { plan, facts, file: new Blob([MP4]), dataUrl: 'data:video/mp4;base64,AAAA' }
      }),
    now: () => 1_000,
    pollSeconds: 0,
    sleep: async () => {},
  }
  const store = createLiveStore(() => deps)
  store.getState().start()
  const page: Harness = {
    live: store.getState,
    seller,
    results,
    keyStore: world.keyStore,
    library: world.library,
    wallet: { set: (next) => ((current = next), listener?.(next)) },
    calls,
    account,
    deps,
    buyerClient: () => store.buyerClient(),
    sign: () => void (signatures += 1),
    close: () => store.getState().shutdown(),
  }
  pages.push(page)
  return page
}

const newWorld = (): World => ({ keyStore: memoryStore(), disk: new IDBFactory(), library: fakeLibrary() })
const studio = () => useStudio.getState()
const isLive = (h: Harness) => vi.waitFor(() => expect(h.live().mode).toBe('live'))
const phaseIs = (h: Harness, phase: string) => vi.waitFor(() => expect(h.live().job?.phase).toBe(phase))

function request(change: Partial<EditRequest> = {}): EditRequest {
  return { kind: 'prompt', range: { start: 2, end: 7 }, prompt: ' pencil sketch ', preset: null, references: [], settings: [], mask: [], modelId: PROMPT_OFFER_ID, resolution: '480p', ...change }
}

async function start(h: Harness, change: Partial<EditRequest> = {}) {
  const wanted = request(change)
  const quote = h.live().quote(wanted.kind, wanted.range, wanted.resolution, wanted.modelId)
  if (!quote.ok) throw new Error(`no quote: ${quote.text}`)
  const result = await h.live().startEdit(wanted, quote.total)
  if (!result.ok) throw new Error(`not started: ${result.text}`)
  return result.layerId
}

const layer = (id: string) => studio().layers.find((l) => l.id === id)

beforeEach(() => {
  vi.stubGlobal('URL', { ...URL, revokeObjectURL: vi.fn() })
  studio().closeClip()
  useStudio.setState({ wholeSeconds: false, wallet: { connected: false, address: null, balanceUsd: 0 } })
  studio().loadClip(CLIP)
})

afterEach(() => {
  for (const page of pages.splice(0)) page.close()
  studio().closeClip()
  vi.unstubAllGlobals()
})

describe('demo and live', () => {
  it('starts in demo mode with no wallet, and says what stands in the way', () => {
    const h = load(newWorld())
    expect(h.live()).toMatchObject({ mode: 'demo', blocker: 'no-wallet', blockerText: 'Connect a wallet to make real edits.', client: 'closed', jobOpen: false, job: null })
    expect(h.live().tools.prompt).toEqual({ available: false, reason: 'Connect a wallet to make real edits.', wired: true, offered: null })
    expect(h.live().tools['swap-person']).toMatchObject({ available: false, wired: true })
    expect(h.calls.openClient).toBe(0)
    expect(studio().wholeSeconds).toBe(false)
  })

  it('does not open the buyer on the wrong network, and says to switch', async () => {
    const h = load(newWorld(), { account: ON_MAINNET })
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    expect(h.live()).toMatchObject({ mode: 'demo', blocker: 'wrong-network', blockerText: 'Switch the wallet to Base.' })
    expect(h.live().wallet).toMatchObject({ address: WALLET, chainId: 1, onBase: false, walletName: 'Test Wallet' })
    expect(h.calls.openClient).toBe(0)
  })

  it('goes live once the wallet is on Base: buyer open, sellers listed, balances read', async () => {
    const h = load(newWorld(), { account: ON_MAINNET })
    await h.live().switchToBase()
    await isLive(h)
    expect(h.live()).toMatchObject({ blocker: null, blockerText: null, client: 'open', busy: null })
    expect(h.live().network).toMatchObject({ status: 'ready', sellers: TEST_SELLERS.length, error: null, checkedAt: 1_000 })
    expect(h.live().offers.relight?.map((o) => o.id)).toEqual([PROMPT_OFFER_ID])
    expect(h.live().tools.prompt).toEqual({ available: true, reason: null, wired: true, offered: true })
    expect(h.live().tools['swap-person']).toMatchObject({ available: false, wired: true, offered: false, reason: 'No seller is offering a model for Swap person right now. Check again in a minute.' })
    expect(h.live().buyer).toMatchObject({ free: 840_750n, held: 159_250n, operator: WALLET, known: true })
    expect(h.live().buyer.address).toMatch(/^0x[0-9a-fA-F]{40}$/)
    expect(h.live().wallet).toMatchObject({ usdc: 880_000n, onBase: true })
    expect(h.calls.openClient).toBe(1)
  })

  it('keeps the sample edits on the sample video on entering live, and turns on whole seconds', async () => {
    studio().loadDemo()
    const samples = studio().layers.map((l) => l.id)
    expect(samples.length).toBeGreaterThan(0)
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    // The sample video keeps its sample strips: they show what the room does.
    expect(studio().layers.map((l) => l.id)).toEqual(samples)
    expect(studio().past.at(-1)?.label).not.toBe('Removed sample edits')
    expect(studio().wholeSeconds).toBe(true)
  })

  it('shows "open in another tab" as a state, keeps the demo, and never goes live', async () => {
    studio().loadDemo()
    const samples = studio().layers.length
    const h = load(newWorld(), { account: ON_BASE, openClient: async () => Promise.reject(new OtherTabError('held')) })
    await vi.waitFor(() => expect(h.live().client).toBe('other-tab'))
    expect(h.live()).toMatchObject({ mode: 'demo', blocker: 'other-tab' })
    expect(h.live().blockerText).toMatch(/open in another tab/)
    expect(studio().layers).toHaveLength(samples)
    expect(h.live().quote('prompt', { start: 2, end: 7 }, '480p')).toMatchObject({ ok: false, reason: 'not-live' })
  })

  it('reports an unreachable relay, and goes live when a later check answers', async () => {
    let up = false
    const h = load(newWorld(), { account: ON_BASE, sellers: async () => (up ? TEST_SELLERS : Promise.reject(new Error('No relay at http://127.0.0.1:8917.'))) })
    await vi.waitFor(() => expect(h.live().blocker).toBe('relay-unreachable'))
    expect(h.live()).toMatchObject({ mode: 'demo', blockerText: 'No relay at http://127.0.0.1:8917.' })
    up = true
    await h.live().refreshNetwork()
    expect(h.live().mode).toBe('live')
  })

  it('returns to demo when the wallet disconnects, and stops snapping', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().disconnect()
    expect(h.live()).toMatchObject({ mode: 'demo', blocker: 'no-wallet' })
    expect(h.live().wallet).toMatchObject({ address: null, usdc: null })
    expect(studio().wholeSeconds).toBe(false)
  })
})

describe('shutting down', () => {
  it('lets go of the buyer, stops listening, and can start again', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    h.close()
    expect(h.live()).toMatchObject({ mode: 'demo', client: 'closed', blocker: 'starting' })
    h.wallet.set(OFF)
    expect(h.live().wallet.address).toBe(WALLET)
    h.wallet.set(ON_BASE)
    h.live().start()
    await isLive(h)
    expect(h.calls.openClient).toBe(2)
  })
})

describe('funding through the connected wallet', () => {
  it('sends each transaction through the wallet provider and records it', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().approve(1_000_000n)
    expect(h.live().lastTx).toEqual({ hash: '0xapprove', action: 'approve', url: 'https://basescan.org/tx/0xapprove', amount: 1_000_000n })
    await h.live().deposit(1_000_000n)
    await h.live().withdraw(840_750n)
    await h.live().setOperator()
    expect(h.calls.chain).toEqual(['approve 1000000', 'deposit 1000000', 'withdraw 840750', 'setOperator'])
    expect(h.live()).toMatchObject({ busy: null, error: null })
  })

  it('leaves an empty deposit another wallet holds for a new one, without a transaction', async () => {
    const OTHER = '0x2222222222222222222222222222222222229999'
    const seen: string[] = []
    let old: string | null = null
    const h = load(newWorld(), {
      account: ON_BASE,
      chain: {
        // The first buyer belongs to another wallet and is empty; any later one has no wallet yet.
        readBuyerAccount: async (buyer) => {
          if (!seen.includes(buyer)) seen.push(buyer)
          old ??= buyer
          return { available: 0n, reserved: 0n, operator: buyer === old ? OTHER : null, operatorNonce: 0n, creditLimit: 500_000_000n, minFirstDeposit: 1_000_000n }
        },
      },
    })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    const before = h.live().buyer.address
    expect(h.live().funding(null).operator).toBe('another-wallet')
    await h.live().startNewBuyer()
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    expect(h.live().buyer.address).not.toBe(before)
    expect(h.live().funding(null)).toMatchObject({ operator: 'unset', setOperator: { state: 'ready' } })
    expect(h.calls.chain).toEqual([])
    expect(h.calls.openClient).toBe(2)
    expect(h.live()).toMatchObject({ busy: null, error: null })
    // A buyer no other wallet holds is left alone.
    await h.live().startNewBuyer()
    expect(h.live().buyer.address).toBe(seen[1])
  })

  it('keeps the buyer when its deposit holds money or this wallet already owns it', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    const before = h.live().buyer.address
    await h.live().startNewBuyer()
    h.account.operator = '0x2222222222222222222222222222222222229999'
    await h.live().refresh()
    await h.live().startNewBuyer()
    expect(h.live().buyer.address).toBe(before)
    expect(h.calls.openClient).toBe(1)
  })

  it('refuses to withdraw more than is free, before the wallet is asked', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().withdraw(900_000n)
    expect(h.calls.chain).toEqual([])
    expect(h.live().error).toBe('Only 0.84075 USDC is free to withdraw')
    h.live().clearError()
    expect(h.live().error).toBeNull()
  })

  it('shows a wallet refusal as one line and is ready for the next action', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    h.deps.chain.approveDeposit = async () => Promise.reject(new Error('Cancelled in the wallet. Nothing was sent.'))
    await h.live().approve(5n)
    expect(h.live()).toMatchObject({ error: 'Cancelled in the wallet. Nothing was sent.', busy: null, lastTx: null })
  })

  it('plans the funding steps from what the chain says', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    expect(h.live().funding(500_000n)).toMatchObject({ operator: 'this-wallet', setOperator: { state: 'done' }, approve: { state: 'ready' }, withdrawable: 840_750n })
    expect(h.live().funding(null).deposit).toEqual({ state: 'blocked', reason: 'Enter an amount in USDC' })
    expect(h.live().funding(5_000_000n).approve).toMatchObject({ state: 'blocked' })
  })
})

describe('a real edit, start to finish', () => {
  it('quotes exactly, and needs only the price free', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    expect(h.live().quote('prompt', { start: 2, end: 7 }, '480p')).toMatchObject({ ok: true, seconds: 5, total: 162_500n, needsFree: 162_500n })
    expect(h.live().quote('prompt', { start: 2, end: 7 }, '1080p')).toMatchObject({ ok: true, total: 650_000n })
    expect(h.live().quote('prompt', { start: 0, end: 7 }, '1080p')).toMatchObject({ ok: false, reason: 'not-enough-free', shortBy: 69_250n })
  })

  it('cuts the source, sends one create, waits, stores the video, and marks the strip ready', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), working(), delivery()] })
    await isLive(h)
    const seenPhases: string[] = []
    const stopWatching = useStudio.subscribe((s) => {
      const phase = s.layers[0]?.live?.phase
      if (phase && seenPhases.at(-1) !== phase) seenPhases.push(phase)
    })
    const id = await start(h)
    expect(layer(id)).toMatchObject({ status: 'rendering', prompt: 'pencil sketch', sellerName: 'Example Seller A', live: { priceUsdc: '162500', resultUrl: null } })
    expect(h.live()).toMatchObject({ jobOpen: true, job: { layerId: id, quotedUsdc: 162_500n } })

    await phaseIs(h, 'delivered')
    stopWatching()
    expect(seenPhases).toEqual(['preparing', 'uploading', 'queued', 'processing', 'downloading', 'delivered'])
    expect(layer(id)).toMatchObject({ status: 'ready', progress: 1, live: { phase: 'delivered', resultId: 'asset_1', resultUrl: 'blob:asset/asset_1', bytes: 16, failure: null, resultWidth: 832, resultHeight: 480 } })
    expect(h.live()).toMatchObject({ jobOpen: false, job: { phase: 'delivered', jobId: 'job_123', acceptedUsdc: 162_500n, bytes: 16, sellerStatus: 'processing' } })
    expect(h.live().job?.log.map((line) => line.text).join('\n')).toMatch(/Source ready: 1280×720, 5 s at 24 frames a second[\s\S]*Accepted\. Job job_123[\s\S]*Delivered/)

    const [create, ...retrieves] = h.seller.sent
    expect(create.path).toBe('/api/v1/video/queue')
    expect(JSON.parse(create.body as string)).toEqual({ model: 'example-video-to-video', video_url: 'data:video/mp4;base64,AAAA', duration: '5s', prompt: 'pencil sketch', resolution: '480p' })
    expect(retrieves.map((r) => r.path)).toEqual(['/api/v1/video/retrieve', '/api/v1/video/retrieve'])

    const record = await h.results.get(id)
    expect(record).toMatchObject({ source: layer(id)!.live!.source, onTimeline: true, assetId: 'asset_1', layer: { status: 'ready', live: { phase: 'delivered', resultId: 'asset_1', resultUrl: null } } })
    expect(record?.video ?? null).toBeNull()
    const stored = h.library.files.get('asset_1')!
    expect(stored).toMatchObject({ origin: 'edited', kind: 'video', name: 'test - Edit with prompt.mp4' })
    expect(stored.blob.size).toBe(16)
    expect(stored.meta).toEqual({ prompt: 'pencil sketch', model: 'Example Video To Video', seller: 'Example Seller A', priceUsdc: '162500', madeWith: 'Edit with prompt', madeFrom: null, duration: 5, width: 832, height: 480 })
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(h.keyStore.getItem('antseed-studio.proof-job')).toBeNull()
  })

  it('stores the video in Assets while the job is still remembered, and forgets the job only after', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    const add = h.library.port.add.bind(h.library.port)
    const jobRemembered: string[] = []
    h.library.port.add = async (input) => {
      jobRemembered.push(`before: ${loadJob(h.keyStore, LIVE_JOB_KEYS) !== null}`)
      await new Promise((resolve) => setTimeout(resolve, 5))
      const asset = await add(input)
      jobRemembered.push(`written: ${loadJob(h.keyStore, LIVE_JOB_KEYS) !== null}`)
      return asset
    }
    await start(h)
    await phaseIs(h, 'delivered')
    expect(jobRemembered).toEqual(['before: true', 'written: true'])
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
  })

  it('keeps the job when the video cannot be stored, and says it was charged', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    h.library.failWith(new Error('quota exceeded'))
    const id = await start(h)
    await phaseIs(h, 'kept')
    expect(h.live().job?.failure).toMatchObject({ charged: 'yes' })
    expect(layer(id)).toMatchObject({ status: 'rendering', live: { phase: 'kept' } })
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)?.tag).toBe(id)
    expect(h.live().jobOpen).toBe(true)
  })

  it('says the video was charged when a job that could not store it is dropped', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    h.library.failWith(new Error('quota exceeded'))
    const id = await start(h)
    await phaseIs(h, 'kept')
    h.live().forgetJob()
    await phaseIs(h, 'failed')
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(layer(id)?.live?.failure).toMatchObject({ charged: 'yes', reason: expect.stringMatching(/charged/) })
    expect(layer(id)?.live?.failure?.reason).not.toMatch(/not charged/)
  })

  it('builds the relight prompt from the preset sentence and the user text', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    const sentence = TOOLS.find((t) => t.kind === 'relight')!.presets.find((p) => p.id === 'night')!.prompt
    const id = await start(h, { kind: 'relight', preset: 'night', prompt: 'Keep the lamp on.' })
    await phaseIs(h, 'delivered')
    expect(JSON.parse(h.seller.sent[0].body as string).prompt).toBe(`${sentence} Keep the lamp on.`)
    expect(layer(id)).toMatchObject({ kind: 'relight', preset: 'night', prompt: `${sentence} Keep the lamp on.` })
    expect(studio().past.at(-1)?.label).toBe('Relight')
  })

  it('does not start when the price is no longer the one agreed', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    const result = await h.live().startEdit(request(), 100_000n)
    expect(result).toMatchObject({ ok: false, reason: 'price-changed' })
    expect(studio().layers).toEqual([])
    expect(h.calls.prepare).toBe(0)
  })

  it('runs an upscale with no words at all: the video, the factor, and the per-video price', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('44000'), delivery()] })
    await isLive(h)
    const id = await start(h, { kind: 'upscale', prompt: 'ignored', modelId: UPSCALE_OFFER_ID, resolution: '2x' })
    expect(layer(id)).toMatchObject({ prompt: '', live: { priceUsdc: '44000' } })
    await phaseIs(h, 'delivered')
    expect(JSON.parse(h.seller.sent[0].body as string)).toEqual({ model: 'example-video-upscale', video_url: 'data:video/mp4;base64,AAAA', duration: '5s', upscale_factor: 2 })
  })

  it('extends like any other edit: the selected seconds as the source, paid by their length, told to continue', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('112500'), delivery()] })
    await isLive(h)
    const id = await start(h, { kind: 'extend', prompt: '', modelId: '' })
    expect(layer(id)).toMatchObject({ kind: 'extend', prompt: 'Continue this video from its last frame with new footage that follows on naturally.', live: { priceUsdc: '112500' } })
    await phaseIs(h, 'delivered')
    expect(JSON.parse(h.seller.sent[0].body as string)).toEqual({
      model: 'example-extend-video',
      video_url: 'data:video/mp4;base64,AAAA',
      duration: '5s',
      prompt: 'Continue this video from its last frame with new footage that follows on naturally.',
      resolution: '480p',
    })
  })

  it('swaps a person: the photo and the video go as references, and nothing starts without the photo', async () => {
    const photo = { name: 'her.jpg', url: 'data:image/jpeg;base64,BBBB' }
    const h = load(newWorld(), { account: ON_BASE, sellers: async () => sellersWithReferenceModel(), steps: [accepted('250000'), delivery()] })
    await isLive(h)
    const wanted = request({ kind: 'swap-person', prompt: 'Keep the blue jacket', modelId: '', resolution: '720p' })
    const quote = h.live().quote('swap-person', wanted.range, '720p', null)
    expect(quote).toMatchObject({ ok: true, total: 250_000n })
    expect(await h.live().startEdit(wanted, 250_000n)).toMatchObject({ ok: false, reason: 'no-reference', text: 'Add a photo of the new person.' })
    expect(await h.live().startEdit({ ...wanted, references: [{ name: 'huge.png', url: `data:image/png;base64,${'A'.repeat(6_000_001)}` }] }, 250_000n)).toMatchObject({ ok: false, reason: 'reference-too-large' })
    expect(studio().layers).toEqual([])
    expect(h.seller.sent).toEqual([])

    const id = await start(h, { ...wanted, references: [photo] })
    expect(layer(id)).toMatchObject({ kind: 'swap-person', references: [photo] })
    await phaseIs(h, 'delivered')
    const lead = 'Replace the person in the video with the person in the reference image. Keep the movement, the camera and the background as they are.'
    expect(JSON.parse(h.seller.sent[0].body as string)).toEqual({
      model: 'example-reference-to-video',
      reference_video_urls: ['data:video/mp4;base64,AAAA'],
      reference_image_urls: [photo.url],
      duration: '5s',
      prompt: `${lead} Keep the blue jacket`,
      resolution: '720p',
    })
  })

  it('starts a camera move from its preset alone', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    const id = await start(h, { kind: 'camera', preset: 'push-in', prompt: '' })
    expect(layer(id)).toMatchObject({ prompt: 'The camera pushes in slowly toward the subject.' })
    await phaseIs(h, 'delivered')
  })

  it('refuses, placing nothing: an empty prompt, a tool that is not live, demo mode', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    expect(await h.live().startEdit(request(), 162_500n)).toMatchObject({ ok: false, reason: 'not-live' })
    await isLive(h)
    expect(await h.live().startEdit(request({ kind: 'location', prompt: '  ' }), 162_500n)).toMatchObject({ ok: false, reason: 'no-prompt', text: 'Describe the change.' })
    expect(await h.live().startEdit(request({ kind: 'relight', prompt: '' }), 162_500n)).toMatchObject({ ok: false, reason: 'no-prompt', text: 'Describe the change or choose a preset.' })
    expect(await h.live().startEdit(request({ kind: 'swap-person' }), 162_500n)).toMatchObject({ ok: false, reason: 'no-offer' })
    expect(await h.live().startEdit(request({ prompt: 'x'.repeat(25_001) }), 162_500n)).toMatchObject({ ok: false, reason: 'prompt-too-long' })
    expect(studio().layers).toEqual([])
    expect(h.seller.sent).toEqual([])
  })

  it('runs one edit at a time', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [{ hold, then: accepted() }, delivery()] })
    await isLive(h)
    await start(h)
    await phaseIs(h, 'uploading')
    expect(await h.live().startEdit(request({ range: { start: 10, end: 14 } }), 130_000n)).toMatchObject({ ok: false, reason: 'busy' })
    expect(h.live().quote('prompt', { start: 10, end: 14 }, '480p')).toMatchObject({ ok: false, reason: 'busy' })
    expect(studio().layers).toHaveLength(1)
    release()
    await phaseIs(h, 'delivered')
    expect(h.live().quote('prompt', { start: 10, end: 14 }, '480p').ok).toBe(true)
  })
})

describe('a real edit that does not go through', () => {
  it('fails without sending anything when the cut does not check out', async () => {
    const prepare = async () => Promise.reject(new SourceRefusedError(['The file has a sound track']))
    const h = load(newWorld(), { account: ON_BASE, prepare })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'failed')
    expect(h.seller.sent).toEqual([])
    expect(layer(id)).toMatchObject({ status: 'failed', live: { phase: 'failed', failure: { charged: 'no' } } })
    expect(layer(id)?.live?.failure?.reason).toMatch(/sound track.*Nothing was sent, so nothing was charged\./)
    expect(h.live().jobOpen).toBe(false)
    expect((await h.results.get(id))?.layer.live?.phase).toBe('failed')
  })

  it('fails with "add funds" when the seller answers 402, and remembers no job', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [json(402, { error: 'payment_required', code: 'insufficient_deposits', requiredReserve: '1000000' })] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'failed')
    expect(layer(id)?.live?.failure).toEqual({ reason: 'The deposit does not have 0.1625 USDC free for this edit (it has 0.84075 USDC). Add funds and try again. Nothing was charged.', charged: 'no' })
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(unansweredCreate(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(h.live().jobOpen).toBe(false)
  })

  it('fails with the seller’s own reason when it refuses, and another edit can start', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [json(400, { error: { code: 'video_source_invalid', message: 'the clip has an audio track' } }), accepted(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'failed')
    expect(layer(id)?.live?.failure?.reason).toMatch(/refused the request and no job started: HTTP 400: video_source_invalid: the clip has an audio track/)
    const second = await start(h, { range: { start: 10, end: 15 } })
    await phaseIs(h, 'delivered')
    expect(layer(second)?.status).toBe('ready')
  })

  it('holds everything after a request that was signed for and got no answer, until the user clears it', async () => {
    const h: Harness = load(newWorld(), { account: ON_BASE, steps: [{ run: () => h.sign(), then: new Error('connection lost') }, accepted(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'no-answer')
    expect(layer(id)).toMatchObject({ status: 'rendering', live: { phase: 'no-answer', failure: { charged: 'unknown' } } })
    expect(h.live().jobOpen).toBe(true)
    expect(unansweredCreate(h.keyStore, LIVE_JOB_KEYS)).toBe(1_000)
    expect(await h.live().startEdit(request({ range: { start: 10, end: 15 } }), 162_500n)).toMatchObject({ ok: false, reason: 'busy' })
    expect(h.seller.sent).toHaveLength(1)

    h.live().clearUnanswered()
    await phaseIs(h, 'failed')
    expect(layer(id)?.live?.failure).toMatchObject({ charged: 'no' })
    expect(unansweredCreate(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    await start(h, { range: { start: 10, end: 15 } })
    await phaseIs(h, 'delivered')
  })

  it('fails with the seller’s reason when the job fails there, uncharged', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), json(200, { status: 'FAILED', error: 'model crashed' })] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'failed')
    expect(layer(id)?.live?.failure).toMatchObject({ charged: 'no' })
    expect(layer(id)?.live?.failure?.reason).toMatch(/model crashed.*The video is not charged\./)
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
  })
})

describe('a seller that states no price', () => {
  const unpriced = () => json(200, { queue_id: 'job_123' })

  it('stops before any download and waits for an answer', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [unpriced(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    expect(h.seller.sent).toHaveLength(1)
    expect(h.live()).toMatchObject({ jobOpen: true, job: { quotedUsdc: 162_500n, acceptedUsdc: null } })
    expect(layer(id)).toMatchObject({ status: 'rendering', live: { phase: 'price-check', priceUsdc: '162500' } })
  })

  it('downloads after a yes', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [unpriced(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    await h.live().acceptPrice()
    expect(h.live().job?.phase).toBe('delivered')
    expect(layer(id)).toMatchObject({ status: 'ready', live: { resultUrl: 'blob:asset/asset_1' } })
  })

  it('downloads nothing after a no, and forgets the job', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [unpriced(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    h.live().declinePrice()
    await phaseIs(h, 'failed')
    expect(h.seller.sent).toHaveLength(1)
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(layer(id)?.live?.failure).toEqual({ reason: 'You declined the unconfirmed price. Nothing was downloaded, so the video is not charged.', charged: 'no' })
  })

  it('still asks after a reload, and downloads nothing on the way in', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [unpriced()] })
    await isLive(first)
    await start(first)
    await phaseIs(first, 'price-check')
    const second = load(world, { account: ON_BASE, steps: [delivery()] })
    await isLive(second)
    await phaseIs(second, 'price-check')
    await second.live().resume()
    expect(second.live().job?.phase).toBe('price-check')
    expect(second.seller.sent).toHaveLength(0)
  })
})

describe('a price above the quote', () => {
  it('stops before any download and waits for an answer', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('200000'), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    expect(h.seller.sent).toHaveLength(1)
    expect(h.live()).toMatchObject({ jobOpen: true, job: { quotedUsdc: 162_500n, acceptedUsdc: 200_000n } })
    expect(layer(id)).toMatchObject({ status: 'rendering', priceUsd: 0.2, live: { phase: 'price-check', priceUsdc: '200000' } })
  })

  it('downloads at the higher price after a yes', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('200000'), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    await h.live().acceptPrice()
    expect(h.live().job?.phase).toBe('delivered')
    expect(layer(id)).toMatchObject({ status: 'ready', live: { priceUsdc: '200000', resultUrl: 'blob:asset/asset_1' } })
  })

  it('downloads nothing after a no, and forgets the job', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('200000'), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    h.live().declinePrice()
    await phaseIs(h, 'failed')
    expect(h.seller.sent).toHaveLength(1)
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(layer(id)?.live?.failure).toEqual({ reason: 'You declined the higher price. Nothing was downloaded, so the video is not charged.', charged: 'no' })
  })

  it('will not download above the 1.00 USDC limit even after a yes', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('1500000'), delivery()] })
    await isLive(h)
    await start(h)
    await phaseIs(h, 'price-check')
    await h.live().acceptPrice()
    expect(h.live().job?.phase).toBe('price-check')
    expect(h.live().job?.error).toBe("The seller's price is 1.5 USDC, above the limit of 1.0 USDC for one edit. Decline it.")
    // The job's own line: nothing lands in the error shared with wallet and funding actions.
    expect(h.live().error).toBeNull()
    expect(h.seller.sent).toHaveLength(1)
  })

  it('keeps a wallet error and the job error apart, and clears the job error on the next job action', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('1500000')] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    await h.live().acceptPrice()
    h.deps.chain.approveDeposit = async () => Promise.reject(new Error('Cancelled in the wallet. Nothing was sent.'))
    await h.live().approve(5n)
    expect(h.live()).toMatchObject({ error: 'Cancelled in the wallet. Nothing was sent.', job: { error: expect.stringMatching(/above the limit/) } })
    h.live().clearError()
    expect(h.live().job?.error).toMatch(/above the limit/)

    h.live().declinePrice()
    await phaseIs(h, 'failed')
    expect(h.live().job?.error).toBeNull()
    expect(layer(id)?.live?.phase).toBe('failed')
  })
})

describe('stopping and resuming', () => {
  it('keeps the job when waiting is stopped, and finishes it on resume', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { hold, then: working() }, delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'queued')
    h.live().stopWaiting()
    release()
    await phaseIs(h, 'kept')
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)?.jobId).toBe('job_123')
    expect(layer(id)).toMatchObject({ status: 'rendering', live: { phase: 'kept', failure: { charged: 'no' } } })
    expect(h.live().jobOpen).toBe(true)

    await h.live().resume()
    expect(h.live().job?.phase).toBe('delivered')
    expect(layer(id)?.status).toBe('ready')
    expect(h.seller.sent.filter((r) => r.path === '/api/v1/video/queue')).toHaveLength(1)
  })

  it('drops a kept job without downloading it', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { hold, then: working() }] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'queued')
    h.live().stopWaiting()
    release()
    await phaseIs(h, 'kept')
    h.live().forgetJob()
    await phaseIs(h, 'failed')
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(layer(id)?.live?.failure?.charged).toBe('no')
    expect(h.live().jobOpen).toBe(false)
  })
})

describe('after a reload', () => {
  it('brings back a delivered edit with a playable address, for the same video only', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'delivered')

    // Reload: the studio starts over on the same video, with nothing connected.
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })
    const second = load(world)
    await vi.waitFor(() => expect(studio().layers).toHaveLength(1))
    expect(studio().layers[0]).toMatchObject({ id, status: 'ready', live: { phase: 'delivered', resultUrl: 'blob:asset/asset_1', bytes: 16 } })
    expect(studio().past).toEqual([])
    expect(second.live().mode).toBe('demo')

    studio().loadClip({ ...CLIP, id: 'clip_other', url: 'blob:another-original' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(studio().layers).toEqual([])
  })

  it('replaces the demo samples with the restored real edits, undoably', async () => {
    const world = newWorld()
    studio().loadDemo()
    const demoClip = studio().clip!
    const first = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'delivered')

    first.close()
    studio().loadDemo()
    expect(studio().clip?.url).toBe(demoClip.url)
    load(world)
    await vi.waitFor(() => expect(studio().layers.map((l) => l.id)).toEqual([id]))
    expect(studio().past.at(-1)?.label).toBe('Removed sample edits')
  })

  it('picks a running job back up once live, without a second create', async () => {
    const world = newWorld()
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const first = load(world, { account: ON_BASE, steps: [accepted(), { hold, then: working() }] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'queued')
    // The tab closes here: the first page never hears back.
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })

    const second = load(world, { steps: [working(), delivery()] })
    await vi.waitFor(() => expect(studio().layers).toHaveLength(1))
    expect(studio().layers[0]).toMatchObject({ id, status: 'rendering', live: { phase: 'kept' } })
    second.wallet.set(ON_BASE)
    await phaseIs(second, 'delivered')
    expect(second.seller.sent.every((r) => r.path === '/api/v1/video/retrieve')).toBe(true)
    expect(layer(id)).toMatchObject({ status: 'ready', live: { phase: 'delivered', resultUrl: 'blob:asset/asset_1' } })
    expect((await second.results.get(id))?.assetId).toBe('asset_1')
    expect(world.library.files.get('asset_1')?.blob.size).toBe(16)
    expect(loadJob(world.keyStore, LIVE_JOB_KEYS)).toBeNull()
    release()
  })

  it('asks again about a higher price it had not been answered on', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [accepted('200000')] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'price-check')
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })

    const second = load(world, { account: ON_BASE, steps: [delivery()] })
    await phaseIs(second, 'price-check')
    expect(second.seller.sent).toEqual([])
    await vi.waitFor(() => expect(layer(id)?.live?.phase).toBe('price-check'))
  })

  it('still holds a request that got no answer', async () => {
    const world = newWorld()
    const first: Harness = load(world, { account: ON_BASE, steps: [{ run: () => first.sign(), then: new Error('connection lost') }] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'no-answer')
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })

    const second = load(world, { account: ON_BASE, steps: [accepted()] })
    await phaseIs(second, 'no-answer')
    await vi.waitFor(() => expect(layer(id)?.live?.phase).toBe('no-answer'))
    expect(second.live().jobOpen).toBe(true)
    expect(await second.live().startEdit(request({ range: { start: 10, end: 15 } }), 162_500n)).toMatchObject({ ok: false, reason: 'busy' })
    expect(second.seller.sent).toEqual([])
  })

  it('does not bring back an edit that never started', async () => {
    const world = newWorld()
    let release = () => {}
    const prepare = () => new Promise<never>((_resolve, reject) => (release = () => reject(new Error('closed'))))
    const first = load(world, { account: ON_BASE, prepare })
    await isLive(first)
    const id = await start(first)
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })

    const second = load(world)
    await vi.waitFor(async () => expect((await second.results.get(id))?.layer.live?.phase).toBe('failed'))
    expect(studio().layers).toEqual([])
    expect((await second.results.get(id))?.layer.live?.failure).toMatchObject({ charged: 'no' })
    release()
  })

  it('does not bring back a strip the user removed, and does after an undo', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'delivered')
    studio().removeLayer(id)
    await vi.waitFor(async () => expect((await first.results.get(id))?.onTimeline).toBe(false))
    expect((await first.results.get(id))?.assetId).toBe('asset_1')
    expect(world.library.files.has('asset_1')).toBe(true)

    studio().undo()
    await vi.waitFor(async () => expect((await first.results.get(id))?.onTimeline).toBe(true))
    studio().trimLayer(id, 3, 6)
    await vi.waitFor(async () => expect((await first.results.get(id))?.layer).toMatchObject({ start: 3, end: 6, fullStart: 2, fullEnd: 7 }))
  })
})

describe('a connection that drops before anything was signed for payment', () => {
  const DROP = () => new Error('Connection to 12D3 closed during request req_1')
  const creates = (h: Harness) => h.seller.sent.filter((r) => r.path === '/api/v1/video/queue')
  const log = (h: Harness) => h.live().job?.log.map((line) => line.text).join('\n') ?? ''

  it('connects again and sends the request once more, and says so in the log', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [DROP(), accepted(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'delivered')
    expect(creates(h)).toHaveLength(2)
    expect(creates(h)[1].body).toBe(creates(h)[0].body)
    expect(h.calls.connects).toBe(2)
    expect(log(h)).toMatch(/ended without an answer before anything was sent for payment \(Connection to 12D3 closed during request req_1\)\. Connecting again and sending it once more\./)
    expect(layer(id)).toMatchObject({ status: 'ready', live: { phase: 'delivered', failure: null } })
    expect(h.library.files.size).toBe(1)
  })

  it('fails plainly after a second drop: nothing charged, nothing held, and the next edit can start', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [DROP(), DROP(), accepted(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'failed')
    expect(creates(h)).toHaveLength(2)
    expect(layer(id)?.live?.failure).toEqual({ reason: 'The connection to the seller dropped before anything was sent for payment. Nothing was charged. That happened twice in a row. Try again.', charged: 'no' })
    expect(h.live().jobOpen).toBe(false)
    expect(unansweredCreate(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()

    const second = await start(h, { range: { start: 10, end: 15 } })
    await phaseIs(h, 'delivered')
    expect(layer(second)?.status).toBe('ready')
  })

  it('never sends again once an authorization was signed', async () => {
    const h: Harness = load(newWorld(), { account: ON_BASE, steps: [{ run: () => h.sign(), then: DROP() }, accepted(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'no-answer')
    expect(creates(h)).toHaveLength(1)
    expect(layer(id)?.live?.failure).toMatchObject({ charged: 'unknown' })
    expect(unansweredCreate(h.keyStore, LIVE_JOB_KEYS)).toBe(1_000)
  })

  it('never sends again when the second try was signed for: that one is held as unanswered', async () => {
    const h: Harness = load(newWorld(), { account: ON_BASE, steps: [DROP(), { run: () => h.sign(), then: DROP() }, accepted()] })
    await isLive(h)
    await start(h)
    await phaseIs(h, 'no-answer')
    expect(creates(h)).toHaveLength(2)
    expect(h.live().jobOpen).toBe(true)
  })

  it('never sends again when the buyer cannot tell what it signed', async () => {
    const h = load(newWorld(), { account: ON_BASE, countsSignatures: false, steps: [DROP(), accepted(), delivery()] })
    await isLive(h)
    await start(h)
    await phaseIs(h, 'no-answer')
    expect(creates(h)).toHaveLength(1)
  })

  it('does not send again after stop was pressed', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [{ hold, then: DROP() }, accepted(), delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'uploading')
    await vi.waitFor(() => expect(creates(h)).toHaveLength(1))
    h.live().stopWaiting()
    release()
    await phaseIs(h, 'failed')
    expect(creates(h)).toHaveLength(1)
    expect(layer(id)?.live?.failure).toEqual({ reason: 'Stopped before the request was answered. The connection to the seller dropped before anything was sent for payment. Nothing was charged.', charged: 'no' })
  })

  it('words a timeout as silence, not as a dropped connection', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [new Error('Request timed out after 120000ms'), new Error('Request timed out after 120000ms')] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'failed')
    expect(layer(id)?.live?.failure?.reason).toBe('The seller did not answer, and nothing had been sent for payment. Nothing was charged. That happened twice in a row. Try again.')
  })
})

describe('the asset library', () => {
  it('names the open video as what the edit was made from, once that video is stored', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    studio().setClipAsset(CLIP.id, 'asset_source')
    await start(h)
    await phaseIs(h, 'delivered')
    expect(h.library.files.get('asset_1')?.meta).toMatchObject({ madeFrom: 'asset_source', madeWith: 'Edit with prompt' })
  })

  it('stores the price that was charged, and no size when the file cannot be read', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted('200000'), delivery()], measure: async () => null })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'price-check')
    await h.live().acceptPrice()
    const meta = h.library.files.get('asset_1')?.meta
    expect(meta).toMatchObject({ priceUsdc: '200000' })
    expect(meta).not.toHaveProperty('width')
    expect(layer(id)?.live).not.toHaveProperty('resultWidth')
    expect(layer(id)?.live).toMatchObject({ phase: 'delivered', resultUrl: 'blob:asset/asset_1' })
  })

  it('puts the sound of the edited seconds back on a silent result before it is stored', async () => {
    const asked: { start: number; end: number }[] = []
    const voiced = new Blob(['the result, with sound'], { type: 'video/mp4' })
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()], restoreSound: async (_result, _original, range) => (asked.push(range), voiced) })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'delivered')
    expect(asked).toEqual([{ start: layer(id)!.fullStart, end: layer(id)!.fullEnd }])
    expect(h.library.files.get('asset_1')?.blob).toBe(voiced)
    expect(layer(id)?.live).toMatchObject({ phase: 'delivered', bytes: voiced.size })
  })

  it('takes the sound from the video’s copy in Assets when another video is open as the result arrives', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const originals: Blob[] = []
    const voiced = new Blob(['the result, with sound'], { type: 'video/mp4' })
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { hold, then: working() }, delivery()], restoreSound: async (_result, original) => (originals.push(original), voiced) })
    await isLive(h)
    const source = new Blob(['the video as it was uploaded'], { type: 'video/mp4' })
    const { id: sourceId } = await h.library.port.add({ origin: 'uploaded', kind: 'video', blob: source, name: 'tea-house.mp4' })
    studio().setClipAsset(CLIP.id, sourceId)
    const id = await start(h)
    await phaseIs(h, 'queued')
    studio().loadClip({ ...CLIP, id: 'clip_other', url: 'blob:another-original' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    release()
    await phaseIs(h, 'delivered')
    expect(originals).toEqual([source])
    expect(h.library.files.get((await h.results.get(id))!.assetId!)?.blob).toBe(voiced)
  })

  it('takes the sound from Assets when the job is delivered after a reload, before the video is open again', async () => {
    const world = newWorld()
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const first = load(world, { account: ON_BASE, steps: [accepted(), { hold, then: working() }] })
    await isLive(first)
    const source = new Blob(['the video as it was uploaded'], { type: 'video/mp4' })
    const { id: sourceId } = await world.library.port.add({ origin: 'uploaded', kind: 'video', blob: source, name: 'tea-house.mp4' })
    studio().setClipAsset(CLIP.id, sourceId)
    const id = await start(first)
    await phaseIs(first, 'queued')
    // The tab closes here, and the new page has not read the video in again when the result arrives.
    first.close()
    studio().closeClip()

    const originals: Blob[] = []
    const voiced = new Blob(['the result, with sound'], { type: 'video/mp4' })
    const second = load(world, { account: ON_BASE, steps: [delivery()], restoreSound: async (_result, original) => (originals.push(original), voiced) })
    await phaseIs(second, 'delivered')
    expect(originals).toEqual([source])
    expect(world.library.files.get((await second.results.get(id))!.assetId!)?.blob).toBe(voiced)
    release()
  })

  it('stores the result as it arrived when there is no sound to add, or adding it throws', async () => {
    const tries: [LiveDeps['restoreSound'], number][] = [
      [async () => null, 2],
      [async () => Promise.reject(new Error('unreadable')), 10],
    ]
    for (const [restoreSound, from] of tries) {
      const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()], restoreSound })
      await isLive(h)
      // Other seconds each time: the strip of the first try is still on the timeline.
      const id = await start(h, { range: { start: from, end: from + 5 } })
      await phaseIs(h, 'delivered')
      expect(layer(id)?.live).toMatchObject({ phase: 'delivered', resultId: 'asset_1' })
      expect(h.library.files.get('asset_1')?.blob.type).toBe('video/mp4')
    }
  })

  it('cuts an edit over an earlier edit from that edit’s video, where it lies under the selection', async () => {
    const cuts: { range: { start: number; end: number }; overlays: unknown }[] = []
    const prepare: LiveDeps['prepare'] = async (_original, range, { overlays }) => {
      cuts.push({ range, overlays: overlays?.map(({ file, ...where }) => ({ ...where, bytes: file.size })) })
      const plan = planSource({ width: 1280, height: 720, frameRate: 24 }, range)
      const facts = { container: 'MP4', videoCodec: 'avc', videoTracks: 1, audioTracks: 0, width: 1280, height: 720, frames: plan.frames, duration: plan.seconds, firstTimestamp: 0, constantFrameRate: true, frameDuration: 1 / 24, bytes: 16 }
      return { plan, facts, file: new Blob([MP4]), dataUrl: 'data:video/mp4;base64,AAAA' }
    }
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery(), accepted(), delivery()], prepare })
    await isLive(h)
    const first = await start(h)
    await phaseIs(h, 'delivered')
    // The second edit starts two seconds into the first and runs past its end.
    await start(h, { range: { start: 4, end: 9 }, prompt: 'now in colour' })
    await phaseIs(h, 'delivered')
    expect(cuts).toEqual([
      { range: { start: 2, end: 7 }, overlays: undefined },
      { range: { start: 4, end: 9 }, overlays: [{ from: 4, to: 7, at: 2, bytes: h.library.files.get('asset_1')!.blob.size }] },
    ])
    expect(layer(first)?.live?.resultId).toBe('asset_1')
  })

  it('sends nothing when the earlier edit under the selection cannot be read', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery(), accepted(), delivery()] })
    await isLive(h)
    await start(h)
    await phaseIs(h, 'delivered')
    h.library.port.bytes = async () => null
    const sent = h.seller.sent.length
    const second = await start(h, { prompt: 'now in colour' })
    await phaseIs(h, 'failed')
    expect(layer(second)?.live?.failure).toMatchObject({ charged: 'no' })
    expect(layer(second)?.live?.failure?.reason).toContain('An earlier edit under these seconds could not be read from Assets')
    expect(h.seller.sent.length).toBe(sent)
  })

  it('still delivers when measuring the file throws', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()], measure: async () => Promise.reject(new Error('not a video')) })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'delivered')
    expect(layer(id)?.live).toMatchObject({ phase: 'delivered', resultId: 'asset_1' })
  })

  it('tells the Assets page which files the editor is using', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    studio().setClipAsset(CLIP.id, 'asset_source')
    await start(h)
    await phaseIs(h, 'delivered')
    expect(h.library.inUse('asset_source')).toBe(true)
    expect(h.library.inUse('asset_1')).toBe(true)
    expect(h.library.inUse('asset_else')).toBe(false)
    h.close()
    expect(h.library.inUse('asset_1')).toBe(false)
  })

  it('leaves a delivered strip in place, with nothing to play, when its file is deleted in Assets', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    studio().setClipAsset(CLIP.id, 'asset_source')
    const id = await start(h)
    await phaseIs(h, 'delivered')
    h.library.remove('asset_1')
    expect(layer(id)).toMatchObject({ status: 'ready', live: { phase: 'delivered', resultId: null, resultUrl: null, missing: true, failure: null } })
    expect(layerStatusText(layer(id)!)).toBe('The file was deleted from Assets')
    // `asset_source` was never in this library, so it reads as deleted too: the clip stays open without a stored copy.
    expect(studio().clip).toMatchObject({ id: CLIP.id, sourceAssetId: null })
  })

  it('restores an edit whose file was deleted as a delivered strip without a result', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'delivered')
    first.close()
    world.library.files.delete('asset_1')

    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })
    load(world)
    await vi.waitFor(() => expect(studio().layers).toHaveLength(1))
    expect(studio().layers[0]).toMatchObject({ id, status: 'ready', live: { phase: 'delivered', resultId: null, resultUrl: null, missing: true, failure: null } })
    expect(layerStatusText(studio().layers[0])).toBe('The file was deleted from Assets')
  })

  it('moves a video kept by the old result store into Assets once, on start, and restores it from there', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'delivered')
    first.close()
    // Put the record back the way the old store wrote it: the MP4 itself, no asset id.
    const old = (await first.results.get(id))!
    world.library.files.clear()
    await first.results.put({ ...old, assetId: null, video: new Blob([MP4], { type: 'video/mp4' }), layer: { ...old.layer, live: { ...old.layer.live!, resultId: id } } })

    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })
    const second = load(world)
    await vi.waitFor(() => expect(studio().layers).toHaveLength(1))
    const moved = (await second.results.get(id))!
    expect(moved.assetId).toBe('asset_2')
    expect(moved.video ?? null).toBeNull()
    expect(world.library.files.get('asset_2')).toMatchObject({ origin: 'edited', kind: 'video', name: 'test - Edit with prompt.mp4', meta: { madeWith: 'Edit with prompt', madeFrom: null, priceUsdc: '162500' } })
    expect(studio().layers[0]).toMatchObject({ id, live: { phase: 'delivered', resultId: 'asset_2', resultUrl: 'blob:asset/asset_2' } })

    // A third start has nothing left to move.
    second.close()
    studio().loadClip({ ...CLIP, id: 'clip_again' })
    load(world)
    await vi.waitFor(() => expect(studio().layers).toHaveLength(1))
    expect(world.library.files.size).toBe(1)
  })

  it('keeps an old video where it is when Assets has no room, and tries again next start', async () => {
    const world = newWorld()
    const first = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'delivered')
    first.close()
    const old = (await first.results.get(id))!
    world.library.files.clear()
    await first.results.put({ ...old, assetId: null, video: new Blob([MP4]) })

    world.library.failWith(new Error('quota exceeded'))
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })
    const second = load(world)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect((await second.results.get(id))?.video?.size).toBe(16)
    expect(studio().layers).toEqual([])
    second.close()

    world.library.failWith(null)
    studio().loadClip({ ...CLIP, id: 'clip_again' })
    load(world)
    await vi.waitFor(() => expect(studio().layers).toHaveLength(1))
    expect(studio().layers[0].live?.resultUrl).toMatch(/^blob:asset\//)
  })

  it('shows the size on the strip while the video downloads', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const big = new Uint8Array(1_250_000)
    big.set(MP4)
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { stream: [big, MP4] }] })
    await isLive(h)
    const add = h.library.port.add.bind(h.library.port)
    const seen: string[] = []
    const stopWatching = useStudio.subscribe((s) => {
      const text = s.layers[0] ? layerStatusText(s.layers[0]) : ''
      if (text.startsWith('Downloading') && seen.at(-1) !== text) seen.push(text)
    })
    h.library.port.add = async (input) => (await hold, add(input))
    await start(h)
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(0))
    release()
    await phaseIs(h, 'delivered')
    stopWatching()
    expect(seen).toContain('Downloading 1.3 MB')
  })
})

describe('the buyer shared with the create pages', () => {
  it('is null until the buyer is open, and null again after shutdown', async () => {
    const h = load(newWorld())
    expect(h.buyerClient()).toBeNull()
    h.wallet.set(ON_BASE)
    await isLive(h)
    expect(h.buyerClient()).not.toBeNull()
    h.close()
    expect(h.buyerClient()).toBeNull()
  })

  it('lists sellers and connects over the same buyer, and cannot close it', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    const shared = h.buyerClient()!
    expect(await shared.sellers()).toBe(TEST_SELLERS)
    expect(await shared.connect(TEST_SELLERS[0])).toBe(h.seller)
    await shared.close()
    expect(h.live()).toMatchObject({ client: 'open', mode: 'live' })
    // The editor still works on the buyer the create page "closed".
    await start(h)
    await phaseIs(h, 'delivered')
    expect(h.calls.openClient).toBe(1)
  })

  it('is null while another tab holds the buyer', async () => {
    const h = load(newWorld(), { account: ON_BASE, openClient: async () => Promise.reject(new OtherTabError('held')) })
    await vi.waitFor(() => expect(h.live().client).toBe('other-tab'))
    expect(h.buyerClient()).toBeNull()
  })
})

describe('prices before a wallet is connected', () => {
  it('loads sellers, offers and what each tool can run with no wallet, and never opens the buyer', async () => {
    const h = load(newWorld())
    await vi.waitFor(() => expect(h.live().network.status).toBe('ready'))
    expect(h.live()).toMatchObject({ mode: 'demo', blocker: 'no-wallet', blockerText: 'Connect a wallet to make real edits.', client: 'closed' })
    expect(h.live().network).toMatchObject({ sellers: TEST_SELLERS.length, error: null, checkedAt: 1_000 })
    expect(h.live().offers.prompt?.map((o) => o.id)).toEqual([PROMPT_OFFER_ID])
    // No seller in the list can run a swap: that is known before a wallet connects, too.
    expect(h.live().tools['swap-person']).toMatchObject({ available: false, wired: true, offered: false })
    // Not available (nothing can be made without a wallet), and known to be on offer: it would work after connecting.
    expect(h.live().tools.prompt).toEqual({ available: false, reason: 'Connect a wallet to make real edits.', wired: true, offered: true })
    expect(h.live().tools.relight).toEqual({ available: false, reason: 'Connect a wallet to make real edits.', wired: true, offered: true })
    expect(h.calls.openClient).toBe(0)
    expect(studio().wholeSeconds).toBe(false)
  })

  it('refuses the quote as not live, with what the edit would cost', async () => {
    const h = load(newWorld())
    await vi.waitFor(() => expect(h.live().network.status).toBe('ready'))
    const quote = h.live().quote('prompt', { start: 2, end: 7 }, '480p')
    expect(quote).toMatchObject({ ok: false, reason: 'not-live', text: 'Connect a wallet to make real edits.', total: 162_500n, totalLabel: '$0.17 (0.1625 USDC)', seconds: 5, resolution: '480p' })
    expect(quote.ok === false && quote.offer?.id).toBe(PROMPT_OFFER_ID)
    expect(quote.ok === false && quote.perSecond).toBe(32_500n)
    // Nothing to price: no total.
    expect(h.live().quote('prompt', null, '480p')).toEqual({ ok: false, reason: 'not-live', text: 'Connect a wallet to make real edits.' })
    expect(h.live().quote('swap-person', { start: 2, end: 7 }, '480p')).toEqual({ ok: false, reason: 'not-live', text: 'Connect a wallet to make real edits.' })
  })

  it('does not start an edit without a wallet, whatever the price shown', async () => {
    const h = load(newWorld())
    await vi.waitFor(() => expect(h.live().network.status).toBe('ready'))
    expect(await h.live().startEdit(request(), 162_500n)).toMatchObject({ ok: false, reason: 'not-live' })
    expect(studio().layers).toEqual([])
  })

  it('reads the list again on refreshNetwork with no wallet, and reports a relay that is down', async () => {
    let up = false
    const h = load(newWorld(), { sellers: async () => (up ? TEST_SELLERS : Promise.reject(new Error('No relay at http://127.0.0.1:8917.'))) })
    await vi.waitFor(() => expect(h.live().network.status).toBe('error'))
    expect(h.live()).toMatchObject({ blocker: 'no-wallet', network: { error: 'No relay at http://127.0.0.1:8917.', checkedAt: null } })
    expect(h.live().tools.prompt).toEqual({ available: false, reason: 'Connect a wallet to make real edits.', wired: true, offered: null })
    up = true
    await h.live().refreshNetwork()
    expect(h.live().tools.prompt).toEqual({ available: false, reason: 'Connect a wallet to make real edits.', wired: true, offered: true })
    expect(h.calls.openClient).toBe(0)
  })

  it('keeps the prices on the wrong network, and still says to switch', async () => {
    const h = load(newWorld(), { account: ON_MAINNET })
    await vi.waitFor(() => expect(h.live().network.status).toBe('ready'))
    expect(h.live()).toMatchObject({ mode: 'demo', blocker: 'wrong-network' })
    expect(h.live().quote('prompt', { start: 2, end: 7 }, '480p')).toMatchObject({ ok: false, reason: 'not-live', text: 'Switch the wallet to Base.', total: 162_500n })
    expect(h.calls.openClient).toBe(0)
  })
})

describe('balances that are not read yet', () => {
  it('says the plan is not known instead of planning from zero', async () => {
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    const h = load(newWorld(), { account: ON_BASE, chain: { readWalletBalances: async () => (await waiting, { usdc: 880_000n, eth: 1_030_000_000_000_000n, allowance: 0n }) } })
    await isLive(h)
    expect(h.live().wallet.usdc).toBeNull()
    const plan = h.live().funding(500_000n)
    expect(plan.known).toBe(false)
    expect(plan.deposit).toEqual({ state: 'blocked', reason: 'Reading your balances from Base…' })
    expect(plan.approve).toEqual({ state: 'blocked', reason: 'Reading your balances from Base…' })
    expect(JSON.stringify(plan, (_key, value) => (typeof value === 'bigint' ? value.toString() : value))).not.toMatch(/holds/)

    answer()
    await vi.waitFor(() => expect(h.live().wallet.usdc).toBe(880_000n))
    const known = h.live().funding(500_000n)
    expect(known).not.toHaveProperty('known')
    expect(known.approve).toMatchObject({ state: 'ready' })
  })

  it('words a balance exactly, never rounded up', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().wallet.usdc).toBe(880_000n))
    expect(h.live().funding(5_000_000n).approve).toEqual({ state: 'blocked', reason: 'This wallet holds 0.88 USDC on Base' })
  })
})

describe('the last transaction', () => {
  const OTHER = '0x2222222222222222222222222222222222222222'

  it('is cleared when the wallet disconnects', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().approve(1_000_000n)
    expect(h.live().lastTx?.hash).toBe('0xapprove')
    await h.live().disconnect()
    expect(h.live().lastTx).toBeNull()
  })

  it('is cleared when another wallet connects, and kept through a network switch of the same wallet', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().approve(1_000_000n)
    h.wallet.set({ ...ON_BASE, chainId: 1 })
    expect(h.live().lastTx?.hash).toBe('0xapprove')
    h.wallet.set({ ...ON_BASE, address: WALLET.toUpperCase().replace('0X', '0x') })
    expect(h.live().lastTx?.hash).toBe('0xapprove')
    h.wallet.set({ ...ON_BASE, address: OTHER })
    expect(h.live().lastTx).toBeNull()
  })
})

describe('a job found after a reload, and its strip', () => {
  const lost = async (world: World) => {
    const first: Harness = load(world, { account: ON_BASE, steps: [{ run: () => first.sign(), then: new Error('connection lost') }] })
    await isLive(first)
    const id = await start(first)
    await phaseIs(first, 'no-answer')
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })
    return id
  }

  it('knows the strip of a request that got no answer, so clearing it ends the strip too', async () => {
    const world = newWorld()
    const id = await lost(world)
    const second = load(world, { account: ON_BASE, steps: [accepted(), delivery()] })
    await phaseIs(second, 'no-answer')
    expect(second.live().job?.layerId).toBe(id)
    await vi.waitFor(() => expect(layer(id)?.live?.phase).toBe('no-answer'))

    second.live().clearUnanswered()
    await phaseIs(second, 'failed')
    expect(layer(id)).toMatchObject({ status: 'failed', live: { phase: 'failed', failure: { charged: 'no' } } })
    expect((await second.results.get(id))?.layer.live?.phase).toBe('failed')
    expect(second.live().jobOpen).toBe(false)
    await start(second, { range: { start: 10, end: 15 } })
    await phaseIs(second, 'delivered')
  })

  it('finds the edit even when another video is open, and ends its record', async () => {
    const world = newWorld()
    const id = await lost(world)
    studio().loadClip({ ...CLIP, id: 'clip_other', url: 'blob:another-original' })
    const second = load(world, { account: ON_BASE })
    await phaseIs(second, 'no-answer')
    expect(second.live().job?.layerId).toBe(id)
    expect(studio().layers).toEqual([])
    second.live().clearUnanswered()
    await phaseIs(second, 'failed')
    await vi.waitFor(async () => expect((await second.results.get(id))?.layer.live?.phase).toBe('failed'))
  })

  it('falls back to the one strip that reads "no answer" when no record names the edit', async () => {
    const world = newWorld()
    world.keyStore.setItem(LIVE_JOB_KEYS.pendingCreate, '900')
    const h = load(world)
    studio().restoreLiveEdits([liveLayer('edit_orphan', { phase: 'no-answer', resultId: null, failure: { reason: 'x', charged: 'unknown' } })])
    h.wallet.set(ON_BASE)
    await phaseIs(h, 'no-answer')
    expect(h.live().job?.layerId).toBe('edit_orphan')
    h.live().clearUnanswered()
    await phaseIs(h, 'failed')
    expect(layer('edit_orphan')?.live?.phase).toBe('failed')
  })

  it('names no strip when there is none to name, and still clears', async () => {
    const world = newWorld()
    world.keyStore.setItem(LIVE_JOB_KEYS.pendingCreate, '900')
    const h = load(world, { account: ON_BASE })
    await phaseIs(h, 'no-answer')
    expect(h.live().job?.layerId).toBeNull()
    h.live().clearUnanswered()
    await phaseIs(h, 'failed')
    expect(unansweredCreate(world.keyStore, LIVE_JOB_KEYS)).toBeNull()
  })

  it('updates the strip when a higher price found after a reload is declined, accepted or dropped', async () => {
    for (const answer of ['decline', 'forget', 'accept'] as const) {
      const world = newWorld()
      studio().loadClip({ ...CLIP, id: `clip_${answer}` })
      const first = load(world, { account: ON_BASE, steps: [accepted('200000')] })
      await isLive(first)
      const id = await start(first)
      await phaseIs(first, 'price-check')
      first.close()
      studio().loadClip({ ...CLIP, id: `clip_${answer}_reloaded` })

      const second = load(world, { account: ON_BASE, steps: [delivery()] })
      await phaseIs(second, 'price-check')
      expect(second.live().job?.layerId).toBe(id)
      await vi.waitFor(() => expect(layer(id)?.live?.phase).toBe('price-check'))
      if (answer === 'decline') second.live().declinePrice()
      else if (answer === 'forget') second.live().forgetJob()
      else await second.live().acceptPrice()
      const end = answer === 'accept' ? 'delivered' : 'failed'
      await phaseIs(second, end)
      await vi.waitFor(() => expect(layer(id)?.live?.phase).toBe(end))
      second.close()
    }
  })

  it('adopts a saved job once, however many ask at the same moment', async () => {
    const world = newWorld()
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const first = load(world, { account: ON_BASE, steps: [accepted(), { hold, then: working() }] })
    await isLive(first)
    await start(first)
    await phaseIs(first, 'queued')
    first.close()
    studio().loadClip({ ...CLIP, id: 'clip_reloaded' })

    let releaseSecond = () => {}
    const holdSecond = new Promise<void>((resolve) => (releaseSecond = resolve))
    const second = load(world, { account: ON_BASE, steps: [{ hold: holdSecond, then: working() }, delivery()] })
    await isLive(second)
    // Going live already picked the job up; nothing asked for now may pick it up a second time.
    const asked = Promise.all([second.live().resume(), second.live().resume(), second.live().startEdit(request(), 162_500n)])
    await vi.waitFor(() => expect(second.seller.sent).toHaveLength(1))
    releaseSecond()
    const [, , refused] = await asked
    expect(refused).toMatchObject({ ok: false, reason: 'busy' })
    await phaseIs(second, 'delivered')
    expect(second.seller.sent.map((r) => r.path)).toEqual(['/api/v1/video/retrieve', '/api/v1/video/retrieve'])
    expect(world.library.files.size).toBe(1)
    expect(studio().layers).toHaveLength(1)
    release()
  })
})

describe('removing the strip of an edit that is still being made', () => {
  it('keeps the job going and in view, and puts its video in Assets', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { hold, then: working() }, delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'queued')

    studio().removeLayer(id)
    expect(studio().layers).toEqual([])
    await vi.waitFor(() => expect(h.live().job?.stripRemoved).toBe(true))
    expect(h.live()).toMatchObject({ jobOpen: true, job: { layerId: id, phase: 'queued' } })
    expect(h.live().job?.log.at(-1)?.text).toBe('Its strip was removed from the timeline. The edit is still being made, and its video will be kept in Assets.')
    // One at a time still holds while it runs.
    expect(await h.live().startEdit(request({ range: { start: 10, end: 15 } }), 162_500n)).toMatchObject({ ok: false, reason: 'busy' })

    release()
    await phaseIs(h, 'delivered')
    expect(h.live().job).toMatchObject({ layerId: id, stripRemoved: true, bytes: 16 })
    expect(h.library.files.get('asset_1')).toMatchObject({ origin: 'edited', name: 'test - Edit with prompt.mp4', meta: { priceUsdc: '162500', madeWith: 'Edit with prompt' } })
    expect(await h.results.get(id)).toMatchObject({ assetId: 'asset_1', onTimeline: false, layer: { live: { phase: 'delivered', resultId: 'asset_1' } } })
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).toBeNull()
    expect(studio().layers).toEqual([])

    // Undoing the removal brings the strip back as it now stands: delivered, and playable.
    studio().undo()
    expect(layer(id)).toMatchObject({ status: 'ready', live: { phase: 'delivered', resultId: 'asset_1', resultUrl: 'blob:asset/asset_1' } })
    await vi.waitFor(() => expect(h.live().job?.stripRemoved).toBe(false))
    await vi.waitFor(async () => expect((await h.results.get(id))?.onTimeline).toBe(true))
  })

  it('says so when the strip comes back while the edit is still being made', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { hold, then: working() }, delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'queued')
    studio().removeLayer(id)
    await vi.waitFor(() => expect(h.live().job?.stripRemoved).toBe(true))
    studio().undo()
    await vi.waitFor(() => expect(h.live().job?.stripRemoved).toBe(false))
    expect(h.live().job?.log.at(-1)?.text).toBe('Its strip is back on the timeline.')
    expect(layer(id)).toMatchObject({ status: 'rendering', live: { phase: 'queued' } })
    release()
    await phaseIs(h, 'delivered')
    expect(layer(id)?.status).toBe('ready')
  })

  it('does not count another video being opened as the strip being removed', async () => {
    let release = () => {}
    const hold = new Promise<void>((resolve) => (release = resolve))
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), { hold, then: working() }, delivery()] })
    await isLive(h)
    const id = await start(h)
    await phaseIs(h, 'queued')
    studio().loadClip({ ...CLIP, id: 'clip_other', url: 'blob:another-original' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.live().job?.stripRemoved ?? false).toBe(false)
    release()
    await phaseIs(h, 'delivered')
    expect(await h.results.get(id)).toMatchObject({ assetId: 'asset_1', onTimeline: true })
    expect(h.library.files.size).toBe(1)
  })
})


describe('paying from the Antseed app', () => {
  const APP = '0x9999999999999999999999999999999999999999'

  /** The Antseed app on this computer: running or not, with a seller behind it that records what the app was asked to send. */
  function fakeApp(running = true, steps: Step[] = []) {
    const seller = fakeSeller(steps)
    const state = { running, opened: 0, seller }
    const app: NonNullable<LiveDeps['app']> = {
      find: async () => (state.running ? { address: APP } : null),
      openClient: async () => {
        if (!state.running) throw new Error('not running')
        state.opened += 1
        return { sellers: async () => TEST_SELLERS, connect: async () => seller, close: () => {} }
      },
    }
    return { app, state }
  }

  it('finds the app, and goes on paying from the studio balance until asked', async () => {
    const { app, state } = fakeApp()
    const h = load(newWorld(), { account: ON_BASE, app })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().appFound).toBe(true))
    expect(h.live().payFrom).toBe('studio')
    expect(h.live().buyer.address).not.toBe(APP)
    expect(state.opened).toBe(0)
    expect(h.calls.openClient).toBe(1)
  })

  it('remembers that the app has been here, so the choice stays in view on a visit with the app closed', async () => {
    const { app, state } = fakeApp()
    const world = newWorld()
    const h = load(world, { account: ON_BASE, app })
    expect(h.live().appSeen).toBe(false)
    await vi.waitFor(() => expect(h.live()).toMatchObject({ appFound: true, appSeen: true }))
    expect(world.keyStore.getItem(APP_SEEN_STORAGE)).toBe('1')
    h.close()
    state.running = false
    const next = load(world, { account: ON_BASE, app })
    await isLive(next)
    await next.live().findApp()
    expect(next.live()).toMatchObject({ appFound: false, appSeen: true, payFrom: 'studio' })
    // Opened again, it is found again.
    state.running = true
    await next.live().findApp()
    expect(next.live()).toMatchObject({ appFound: true, appSeen: true })
  })

  it('offers nothing where there is no app to reach', async () => {
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().findApp()
    await h.live().setPayFrom('app')
    expect(h.live()).toMatchObject({ appFound: false, appSeen: false, payFrom: 'studio', busy: null })
  })

  it('switches to the app deposit with no transaction, shows its balance, and remembers the choice', async () => {
    const { app, state } = fakeApp()
    const world = newWorld()
    const read: string[] = []
    const chain = { readBuyerAccount: async (buyer: string) => (read.push(buyer), { available: buyer === APP ? 7_000_000n : 0n, reserved: 0n, operator: WALLET, operatorNonce: 1n, creditLimit: 500_000_000n, minFirstDeposit: 1_000_000n }) }
    const h = load(world, { account: ON_BASE, app, chain })
    await isLive(h)
    await h.live().setPayFrom('app')
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    expect(h.live()).toMatchObject({ payFrom: 'app', busy: null, error: null, buyer: { address: APP, free: 7_000_000n } })
    expect(state.opened).toBe(1)
    expect(h.calls.chain).toEqual([])
    expect(world.keyStore.getItem(PAY_FROM_STORAGE)).toBe('app')

    // The next visit pays from the app again, without opening the studio's own buyer.
    h.close()
    const next = load(world, { account: ON_BASE, app, chain })
    await isLive(next)
    expect(next.live()).toMatchObject({ payFrom: 'app', buyer: { address: APP } })
    expect(next.calls.openClient).toBe(0)

    // And back: the studio's own deposit, under its own address.
    await next.live().setPayFrom('studio')
    await isLive(next)
    expect(next.live().payFrom).toBe('studio')
    expect(next.live().buyer.address).not.toBe(APP)
    expect(next.calls.openClient).toBe(1)
    expect(world.keyStore.getItem(PAY_FROM_STORAGE)).toBe('studio')
  })

  it('sends an edit through the app and delivers its video', async () => {
    const { app, state } = fakeApp(true, [accepted(), working(), delivery()])
    const h = load(newWorld(), { account: ON_BASE, app })
    await isLive(h)
    await h.live().setPayFrom('app')
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    const id = await start(h)
    await phaseIs(h, 'delivered')
    expect(state.seller.sent.map((sent) => sent.path)).toEqual(['/api/v1/video/queue', '/api/v1/video/retrieve', '/api/v1/video/retrieve'])
    expect(h.seller.sent).toEqual([])
    expect(layer(id)?.live?.phase).toBe('delivered')
  })

  it('leaves naming the wallet that may withdraw to the app, which holds the key', async () => {
    const { app } = fakeApp()
    const h = load(newWorld(), { account: ON_BASE, app, chain: { readBuyerAccount: async () => ({ available: 0n, reserved: 0n, operator: null, operatorNonce: 0n, creditLimit: 500_000_000n, minFirstDeposit: 1_000_000n }) } })
    await isLive(h)
    await h.live().setPayFrom('app')
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    const plan = h.live().funding(1_000_000n)
    expect(plan.setOperator).toEqual({ state: 'blocked', reason: 'Set this wallet as the authorized wallet in the Antseed app first' })
    expect(plan.deposit.state).toBe('blocked')
    await h.live().setOperator()
    expect(h.calls.chain).toEqual([])
    expect(h.live().error).toBe('Set this wallet as the authorized wallet in the Antseed app first')
    // The app's buyer is never swapped for a new one.
    await h.live().startNewBuyer()
    expect(h.live().buyer.address).toBe(APP)
  })

  it('keeps the choice when the app is not running, says so, and goes live once it is', async () => {
    const { app, state } = fakeApp(false)
    const world = newWorld()
    world.keyStore.setItem(PAY_FROM_STORAGE, 'app')
    const h = load(world, { account: ON_BASE, app })
    await vi.waitFor(() => expect(h.live().blocker).toBe('client-error'))
    expect(h.live()).toMatchObject({ mode: 'demo', payFrom: 'app', appFound: false, blockerText: 'The Antseed app is not running on this computer. Start it, or pay from the studio balance.' })
    expect(h.calls.openClient).toBe(0)
    state.running = true
    await h.live().refreshNetwork()
    await isLive(h)
    expect(h.live()).toMatchObject({ payFrom: 'app', appFound: true, buyer: { address: APP } })
  })

  it('does not change what pays while a job is open', async () => {
    const { app, state } = fakeApp()
    const h = load(newWorld(), { account: ON_BASE, app, steps: [accepted(), new Error('gone'), new Error('gone'), new Error('gone'), new Error('gone'), new Error('gone')] })
    await isLive(h)
    await start(h)
    await phaseIs(h, 'kept')
    await h.live().setPayFrom('app')
    expect(h.live()).toMatchObject({ payFrom: 'studio', error: 'A job is still open with the current balance. Let it finish first.' })
    expect(state.opened).toBe(0)
    expect(loadJob(h.keyStore, LIVE_JOB_KEYS)).not.toBeNull()
  })
})

describe('money that must not go missing or be misreported', () => {
  const OTHER = '0x2222222222222222222222222222222222229999'
  const heldByOther = (free: () => bigint): BuyerAccount => ({ available: free(), reserved: 0n, operator: OTHER, operatorNonce: 0n, creditLimit: 500_000_000n, minFirstDeposit: 1_000_000n })

  it('drops a balance read that answers after a newer one', async () => {
    let free = 1_000_000n
    let slow = false
    const held: (() => void)[] = []
    const h = load(newWorld(), {
      account: ON_BASE,
      chain: {
        readBuyerAccount: async () => {
          const seen = { ...heldByOther(() => free), operator: WALLET }
          if (slow) await new Promise<void>((release) => held.push(release))
          return seen
        },
        depositFor: async () => ((free += 5_000_000n), { hash: '0xdeposit' }),
      },
    })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.free).toBe(1_000_000n))
    // A wallet event starts a read that sees 1.00 and is slow to answer.
    slow = true
    h.wallet.set(ON_BASE)
    await vi.waitFor(() => expect(held.length).toBe(1))
    slow = false
    await h.live().deposit(5_000_000n)
    expect(h.live().buyer.free).toBe(6_000_000n)
    held[0]()
    await new Promise((done) => setTimeout(done, 10))
    expect(h.live().buyer.free).toBe(6_000_000n)
  })

  it('keeps the amount with the last transaction, and shows no link to a wallet that did not send it', async () => {
    let release: (() => void) | null = null
    const h = load(newWorld(), { account: ON_BASE })
    await isLive(h)
    await h.live().withdraw(500_000n)
    expect(h.live().lastTx).toMatchObject({ action: 'withdraw', hash: '0xwithdraw', amount: 500_000n })
    h.deps.chain.approveDeposit = () => new Promise((sent) => (release = () => sent({ hash: '0xfromFirst' })))
    const sending = h.live().approve(1_000_000n)
    await vi.waitFor(() => expect(release).not.toBeNull())
    h.wallet.set({ ...ON_BASE, address: OTHER })
    release!()
    await sending
    expect(h.live().lastTx).toBeNull()
  })

  it('reads the deposit from Base again before "Use this wallet" leaves it', async () => {
    let free = 0n
    const h = load(newWorld(), { account: ON_BASE, chain: { readBuyerAccount: async () => heldByOther(() => free) } })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    const before = h.live().buyer.address
    // Funded since this page last read it, from another tab or device.
    free = 5_000_000n
    await h.live().startNewBuyer()
    expect(h.live().buyer.address).toBe(before)
    expect(h.live()).toMatchObject({ busy: null, error: 'The current deposit is not empty. Withdraw it with the wallet that funded it first.' })
  })

  it('keeps the buyer when the deposit cannot be read', async () => {
    let fail = false
    const h = load(newWorld(), {
      account: ON_BASE,
      chain: {
        readBuyerAccount: async () => {
          if (fail) throw new Error('Failed to fetch')
          return heldByOther(() => 0n)
        },
      },
    })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    const before = h.live().buyer.address
    fail = true
    await h.live().startNewBuyer()
    expect(h.live().buyer.address).toBe(before)
    expect(h.live().error).toContain('could not be read from Base')
  })

  it('does not leave a buyer while a Video page job waits under it', async () => {
    const world = newWorld()
    const h = load(world, { account: ON_BASE, chain: { readBuyerAccount: async () => heldByOther(() => 0n) } })
    await isLive(h)
    await vi.waitFor(() => expect(h.live().buyer.known).toBe(true))
    world.keyStore.setItem(
      GENERATION_JOB_KEYS.job,
      JSON.stringify({ sellerPeerId: 'p', provider: 'venice', service: 's', protocol: 'venice-video', jobId: 'job_1', priceUsdc: '100000', quotedUsdc: '100000', seconds: 5, resolution: '480p', prompt: 'x', createdAt: 1 }),
    )
    const before = h.live().buyer.address
    await h.live().startNewBuyer()
    expect(h.live().buyer.address).toBe(before)
    expect(h.live().error).toBe('A job is still open with the current deposit. Let it finish first.')
  })

  it('reads the buyer key again on "Try again" after it could not be read once', async () => {
    const world = newWorld()
    const real = browserVault(world.disk)!
    let fail = true
    const h = load(world)
    h.deps.keyVault = {
      read: () => (fail ? Promise.reject(new Error('held by another tab')) : real.read()),
      claim: (candidate) => (fail ? Promise.reject(new Error('held by another tab')) : real.claim(candidate)),
    }
    h.wallet.set(ON_BASE)
    await vi.waitFor(() => expect(h.live().blocker).toBe('client-error'))
    fail = false
    await h.live().refreshNetwork()
    await isLive(h)
  })

  it('still says a video was charged after it is dropped, when it had been downloaded and could not be stored', async () => {
    const h = load(newWorld(), { account: ON_BASE, steps: [accepted(), delivery()] })
    await isLive(h)
    h.library.failWith(new Error('quota exceeded'))
    const id = await start(h)
    await phaseIs(h, 'kept')
    expect(layer(id)?.live?.failure).toMatchObject({ charged: 'yes' })
    h.live().forgetJob()
    await phaseIs(h, 'failed')
    expect(layer(id)?.live?.failure).toMatchObject({ charged: 'yes' })
  })
})

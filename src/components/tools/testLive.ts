/**
 * A stand-in for the live store's state, for this folder's tests. The offers
 * are the made-up seller snapshot and the quote is the real quoting code, so
 * prices and refusals are the ones the app would show; every action is a spy
 * that does nothing. No network, no wallet, no payment.
 */
import { vi } from 'vitest'
import type { LiveBlocker, LiveJob, LiveNetwork, LiveState } from '../../live'
import { offersByTool } from '../../live/offers.ts'
import { quoteLive } from '../../live/quote.ts'
import { TEST_OFFERS } from '../../live/testOffers.ts'
import { toolAvailability } from '../../live/tools.ts'
import { TOOLS } from '../../studio/catalog'
import { useStudio } from '../../studio/store'
import type { EditKind } from '../../studio/types'

export interface LiveScene {
  /** The one thing in the way of live. Left out or null: the studio is live. */
  blocker?: LiveBlocker | null
  /** Whether the seller list has been read. Left out: read when live, not read otherwise. */
  sellersKnown?: boolean
  /** What the deposit has free, in USDC base units. Null while it is not read. */
  free?: bigint | null
  job?: LiveJob | null
  network?: Partial<LiveNetwork>
  error?: string | null
}

const BLOCKER_TEXT: Record<LiveBlocker, string> = {
  'no-wallet': 'Connect a wallet to make real edits.',
  'wrong-network': 'Switch the wallet to Base.',
  starting: 'Looking for sellers…',
  'other-tab': 'The studio is open in another tab. Close that tab, then reload this one.',
  'relay-unreachable': 'fetch failed',
  'client-error': 'The connection to the network could not be opened.',
}

const WALLET = '0x1111111111111111111111111111111111111111'

export function liveScene(scene: LiveScene = {}): LiveState {
  const blocker = scene.blocker ?? null
  const live = blocker === null
  const blockerText = blocker === null ? null : BLOCKER_TEXT[blocker]
  const raw = (scene.sellersKnown ?? live) ? TEST_OFFERS : []
  const free = scene.free === undefined ? 840_750n : scene.free
  const job = scene.job ?? null
  const jobOpen = job !== null && job.phase !== 'delivered' && job.phase !== 'failed'
  const connected = blocker !== 'no-wallet'

  // The same rule the store applies: a tool that is not wired says so in either mode.
  const tools = {} as LiveState['tools']
  for (const { kind } of TOOLS) {
    const tool = toolAvailability(kind, raw)
    if (tool.available) tools[kind] = live ? { available: true, reason: null } : { available: false, reason: blockerText }
    else tools[kind] = { available: false, reason: tool.reason === 'not-wired' || live ? tool.text : blockerText }
  }

  return {
    mode: live ? 'live' : 'demo',
    blocker,
    blockerText,
    client: live ? 'open' : 'closed',
    network: {
      status: raw.length > 0 ? 'ready' : 'idle',
      sellers: raw.length > 0 ? 2 : 0,
      error: null,
      checkedAt: raw.length > 0 ? 1_000 : null,
      ...scene.network,
    },
    offers: offersByTool(raw),
    tools,
    wallet: {
      status: connected ? 'connected' : 'disconnected',
      address: connected ? WALLET : null,
      chainId: connected ? (blocker === 'wrong-network' ? 1 : 8453) : null,
      onBase: connected && blocker !== 'wrong-network',
      walletName: connected ? 'Test Wallet' : null,
      usdc: null,
      eth: null,
      allowance: null,
    },
    buyer: { address: connected ? WALLET : null, free, held: 0n, operator: null, creditLimit: null, minFirstDeposit: null, known: free !== null },
    payFrom: 'studio',
    appFound: false,
    appSeen: false,
    busy: null,
    lastTx: null,
    error: scene.error ?? null,
    job,
    jobOpen,
    start: vi.fn(),
    shutdown: vi.fn(),
    refresh: vi.fn(async () => {}),
    reread: vi.fn(),
    refreshNetwork: vi.fn(async () => {}),
    switchToBase: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    startNewBuyer: vi.fn(async () => {}),
    setPayFrom: vi.fn(async () => {}),
    findApp: vi.fn(async () => {}),
    setOperator: vi.fn(async () => {}),
    approve: vi.fn(async () => {}),
    deposit: vi.fn(async () => {}),
    withdraw: vi.fn(async () => {}),
    funding: vi.fn(() => {
      throw new Error('not used in these tests')
    }),
    clearError: vi.fn(),
    quote: (kind: EditKind, range, resolution, offerId = null) =>
      quoteLive({
        live,
        notLiveText: blockerText,
        kind,
        range,
        resolution,
        offers: raw,
        offerId: offerId || null,
        free,
        jobOpen,
        clipDuration: useStudio.getState().clip?.duration ?? 0,
      }),
    startEdit: vi.fn(async () => ({ ok: true as const, layerId: 'edit_test' })),
    resume: vi.fn(async () => {}),
    stopWaiting: vi.fn(),
    forgetJob: vi.fn(),
    acceptPrice: vi.fn(async () => {}),
    declinePrice: vi.fn(),
    clearUnanswered: vi.fn(),
  }
}

/** A job for a strip, for tests of the edit details. */
export function liveJob(layerId: string | null, patch: Partial<LiveJob> = {}): LiveJob {
  return {
    layerId,
    phase: 'processing',
    jobId: 'job_123',
    sellerName: 'Example Seller A',
    modelName: 'Example Video To Video',
    quotedUsdc: 162_500n,
    acceptedUsdc: null,
    prepared: 1,
    bytes: 0,
    sellerStatus: null,
    log: [],
    failure: null,
    startedAt: 1_000_000,
    ...patch,
  }
}

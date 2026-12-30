/**
 * The shape of the live store: what it needs from outside (`LiveDeps`), what
 * it shows (`LiveState`) and the fixed values both start from. No behaviour;
 * that is in store.ts.
 */
import type { StoreApi } from 'zustand/vanilla'
import type { SellerSummary } from '@antseed/web-sdk'
import type { Eip1193Provider } from 'ethers'
import type { KeyValueStore, KeyVault } from '../network/buyerKey.ts'
import type { FundingPlan } from '../network/funding.ts'
import type { EditOffer } from '../network/offers.ts'
import type { EditSession, JobKeys } from '../network/videoEdit.ts'
import type { BuyerAccount, SentTransaction, WalletBalances } from '../network/wallet.ts'
import type { AssetPort } from './assets.ts'
import type { StudioState } from '../studio/store'
import type { Clip, EditKind, EditRequest, LiveFailure, LivePhase, TimeRange } from '../studio/types'
import type { ClientStatus, LiveBlocker, LiveMode } from './mode.ts'
import type { LiveOffer } from './offers.ts'
import type { PrepareOptions, PreparedSource } from './prepare.ts'
import type { LiveQuoteResult, LiveRefusal } from './quote.ts'
import type { ResultStore } from './results.ts'
import { LIVE_TOOLS, toolAvailability } from './tools.ts'
import type { WalletAccount, WalletPort } from './walletPort.ts'

/** The editor's own job keys, apart from the proof page's, so neither picks up the other's job. */
export const LIVE_JOB_KEYS: JobKeys = { job: 'antseed-studio.live-job', pendingCreate: 'antseed-studio.live-create-sent' }

/**
 * What pays for the work: the studio's own deposit, spent with the key in this
 * browser, or the deposit of the Antseed app running on this computer, spent
 * by that app with its own key.
 */
export type PayFrom = 'studio' | 'app'

/** Where the choice of `PayFrom` is remembered. */
export const PAY_FROM_STORAGE = 'antseed-studio.pay-from'

/** Where it is remembered that the Antseed app has been found on this computer before. */
export const APP_SEEN_STORAGE = 'antseed-studio.app-seen'

/** Thrown by `LiveDeps.openClient` when another tab of this browser holds the buyer. */
export class OtherTabError extends Error {}

/** The buyer on the network: the seller list, and a connection to one seller. */
export interface LiveClient {
  sellers(): Promise<SellerSummary[]>
  /** The connection to one seller, opened if it is not open. Calls for the same seller share one connection. */
  connect(seller: SellerSummary): Promise<EditSession>
  close(): Promise<void> | void
  /**
   * How many payment authorizations the buyer's key has signed since the buyer
   * opened, or null when that cannot be told. A request that ends without an
   * answer while this has not moved was never authorized for payment.
   */
  paymentSignatures?(): number | null
}

/** What `createLiveStore` returns: the zustand store, and the open buyer for app code that shares it. */
export type LiveStore = StoreApi<LiveState> & {
  /**
   * The open buyer, or null unless `client` is `open`. For code that shares the
   * buyer (the create pages): `sellers()` and `connect(seller)` work, `close()`
   * does nothing, because the editor owns the buyer and closes it itself.
   */
  buyerClient(): LiveClient | null
}

/**
 * The editor's own state, as the live store reads and changes it: the open
 * video and the strips on the timeline. The app passes `useStudio`; a test may
 * pass any store of the same shape.
 */
export type StudioPort = Pick<StoreApi<StudioState>, 'getState' | 'subscribe'>

/** Everything the store needs from outside itself. */
export interface LiveDeps {
  /** Left out, the app's own studio store. */
  studio?: StudioPort
  wallet: WalletPort
  /** Where the encrypted buyer key and the job are remembered (localStorage). */
  keyStore: KeyValueStore
  /** Where the key that encrypts the buyer key lives. Left out, this browser's IndexedDB; null keeps the buyer key in plain form. */
  keyVault?: KeyVault | null
  /** Opens the buyer. Throws `OtherTabError` when another tab holds it. */
  openClient(privateKey: string, events: { onNote(text: string): void }): Promise<LiveClient>
  /**
   * The Antseed app on this computer, as a second buyer to pay from. `find`
   * answers its buyer's address, or null when no app can be reached; it never
   * throws. `openClient` sends requests through the app. Left out, the studio
   * pays from its own deposit only.
   */
  app?: {
    find(): Promise<{ address: string } | null>
    openClient(events: { onNote(text: string): void }): Promise<LiveClient>
  }
  /** The relay's seller list read without a buyer, so offers and prices are known before a wallet connects. Left out, they are known only once the buyer is open. */
  listSellers?(): Promise<SellerSummary[]>
  chain: {
    readBuyerAccount(buyer: string): Promise<BuyerAccount>
    readWalletBalances(wallet: string): Promise<WalletBalances>
    setOperator(buyerPrivateKey: string, wallet: string, provider: Eip1193Provider): Promise<SentTransaction>
    approveDeposit(wallet: string, amount: bigint, provider: Eip1193Provider): Promise<SentTransaction>
    depositFor(buyer: string, wallet: string, amount: bigint, provider: Eip1193Provider): Promise<SentTransaction>
    withdrawTo(buyer: string, wallet: string, amount: bigint, provider: Eip1193Provider): Promise<SentTransaction>
  }
  /** A wallet or chain error as one plain line. */
  errorText(cause: unknown): string
  results: ResultStore
  /** The asset library: where every delivered video is kept. */
  assets: AssetPort
  /** The real size of a delivered video in pixels, or null when the file cannot be read. Never throws. */
  measure?(video: Blob): Promise<{ width: number; height: number } | null>
  /**
   * A silent result with the sound of the seconds it was made from copied onto
   * it (`restoreSound` in sound.ts), or null when the result is to be left as
   * it is. Never throws. Left out, results are kept as they arrive.
   */
  restoreSound?(result: Blob, original: Blob, range: TimeRange): Promise<Blob | null>
  /** The bytes of the open video, exactly as the user gave it. */
  loadOriginal(clip: Clip): Promise<Blob>
  /** Cut and encode the chosen seconds, and refuse the file unless it checks out. */
  prepare(original: Blob, range: TimeRange, options: PrepareOptions): Promise<PreparedSource>
  now(): number
  /** Seconds between checks on a running job. Tests pass 0. */
  pollSeconds?: number
  sleep?(ms: number, signal?: AbortSignal): Promise<void>
}

export type LiveAction = 'switch-network' | 'disconnect' | 'set-operator' | 'approve' | 'deposit' | 'withdraw' | 'refresh' | 'network' | 'new-buyer' | 'pay-from'

export interface LiveNetwork {
  /** `idle` until the buyer is open; `checking` while the relay is asked; `ready` or `error` after. */
  status: 'idle' | 'checking' | 'ready' | 'error'
  /** How many sellers the relay listed last time it answered. */
  sellers: number
  /** The last failure as one line, or null. Old offers are kept while this is set. */
  error: string | null
  /** When the relay last answered (epoch ms), or null if it never has. */
  checkedAt: number | null
}

export interface LiveWallet {
  status: WalletAccount['status']
  /** The connected wallet's address, or null. */
  address: string | null
  /** The chain the wallet is on (8453 is Base), or null when not connected. */
  chainId: number | null
  /** True when connected and on Base. */
  onBase: boolean
  /** The wallet's name, as RainbowKit gives it. */
  walletName: string | null
  /** USDC in the wallet on Base, in base units; null until read. */
  usdc: bigint | null
  /** ETH in the wallet on Base, in wei; null until read. Pays the network fee of the funding transactions. */
  eth: bigint | null
  /** USDC the wallet already lets the deposits contract take, in base units; null until read. */
  allowance: bigint | null
}

export interface LiveBuyer {
  /** The buyer's address: the signing key made in this browser, shared with the proof page. Null until a wallet connects. */
  address: string | null
  /** Deposit free to spend, in USDC base units; null until read. This is the editor's balance. */
  free: bigint | null
  /** Deposit held for edits being paid, in USDC base units; null until read. Comes back to `free` when the seller settles. */
  held: bigint | null
  /** The one wallet allowed to withdraw the deposit; null while none is set (and until read). */
  operator: string | null
  /** The most this buyer's deposit may hold, in USDC base units; null until read. */
  creditLimit: bigint | null
  /** The smallest first deposit the contract takes, in USDC base units; null until read. */
  minFirstDeposit: bigint | null
  /** True once the deposit has been read from the chain at least once. */
  known: boolean
}

export interface LiveLogLine {
  /** Epoch ms. */
  at: number
  text: string
}

/** The one real edit that is running, waiting, or just ended. */
export interface LiveJob {
  /** The strip this job fills, kept even after that strip is removed from the timeline (see `stripRemoved`). Null only for a job found after a reload whose edit is no longer on record. */
  layerId: string | null
  phase: LivePhase
  /** The seller's id for the job, once accepted. */
  jobId: string | null
  sellerName: string
  modelName: string
  /** The price the user agreed to, in USDC base units. */
  quotedUsdc: bigint
  /** The price the seller accepted the job at, or null when not accepted yet or not reported. */
  acceptedUsdc: bigint | null
  /** 0 to 1 while `preparing` (the cut being encoded in this browser). */
  prepared: number
  /** Bytes of the finished video received so far. */
  bytes: number
  /** The seller's last word on the job ("processing"), or null. */
  sellerStatus: string | null
  /** What happened, oldest first. */
  log: LiveLogLine[]
  /** Set in `failed`, `kept` and `no-answer`: why, and whether anything was charged. */
  failure: LiveFailure | null
  /** When the edit started (epoch ms). */
  startedAt: number
  /**
   * Why the last thing asked of this job (accept, decline, resume, stop,
   * forget, clear) was not done, as one plain line; null or absent otherwise.
   * The job's own line: `LiveState.error` is for wallet and funding actions.
   */
  error?: string | null
  /**
   * True while this job's strip is off the timeline because the user removed
   * it. The job goes on all the same, and its video is kept in Assets when it
   * is delivered; undoing the removal brings the strip back as it then stands.
   */
  stripRemoved?: boolean
}

export type StartRefusal =
  | LiveRefusal
  | { ok: false; reason: 'no-clip' | 'no-prompt' | 'prompt-too-long' | 'no-reference' | 'reference-too-large' | 'price-changed' | 'storage'; text: string }

export type StartResult = { ok: true; layerId: string } | StartRefusal

export interface ToolState {
  /** True when the tool can make a real edit right now: the studio is live and a seller offers a model for it. */
  available: boolean
  /** Why not, as one plain line; null when available. While the studio is not live this is the reason it is not live. */
  reason: string | null
  /** True when the tool is one the network can run at all. Says nothing about the wallet. */
  wired?: boolean
  /**
   * Whether a seller offers a model for this tool right now, known without a
   * wallet: null until the seller list has been read. With `wired`, it tells a
   * tool that would work once a wallet is connected (`offered: true`) from one
   * with no seller (`offered: false`).
   */
  offered?: boolean | null
}

export interface LiveState {
  /** `demo`: pretend funds and placeholder looks, exactly as before. `live`: every Generate is a real, paid network edit. */
  mode: LiveMode
  /** In demo mode, the one thing in the way of live; null in live mode. */
  blocker: LiveBlocker | null
  /** `blocker` as one plain line, ready to show; null in live mode. */
  blockerText: string | null
  /** Where the buyer's connection to the network stands. `other-tab` is the "studio is open in another tab" state. */
  client: ClientStatus

  /** The relay and its seller list. */
  network: LiveNetwork
  /** The usable offers of each live tool, cheapest first (`[0]` is the one to preselect). Empty or missing means none. */
  offers: Partial<Record<EditKind, LiveOffer[]>>
  /** For every tool: can it make a real edit now, and if not, why. */
  tools: Record<EditKind, ToolState>

  /** Which deposit pays: the studio's own, or the Antseed app's. Remembered across visits. */
  payFrom: PayFrom
  /** True once the Antseed app has been found on this computer; false when it was looked for and not found, or not looked for yet. */
  appFound: boolean
  /** True when the app has been found on this computer at some time, now or on an earlier visit: the choice stays in view while the app is closed. */
  appSeen: boolean

  /** The user's wallet, as wagmi reports it, with its Base balances. */
  wallet: LiveWallet
  /** The buyer and its deposit. */
  buyer: LiveBuyer

  /** The wallet or network action in flight, or null. While set, the other actions refuse to start. */
  busy: LiveAction | null
  /** The last transaction the wallet sent for us, with a link to it and the USDC it moved (null when it moved none); null before the first. */
  lastTx: { hash: string; action: LiveAction; url: string; amount: bigint | null } | null
  /** The last failure of an action, as one plain line; null when the last one worked. Cleared by `clearError` and by the next action. */
  error: string | null

  /** The real edit in flight or just ended; null when there has been none. */
  job: LiveJob | null
  /** True while a new edit may not start: one is running, kept, awaiting a price answer, or unanswered. */
  jobOpen: boolean

  /** Begin watching the wallet and the open video. Call once when the app starts; safe to call again. */
  start(): void
  /** Stop watching, stop waiting on a job (it is kept) and close the buyer, freeing it for another tab. `start()` begins again. */
  shutdown(): void
  /** Read the wallet's balances and the deposit from the chain again. */
  refresh(): Promise<void>
  /** Reads the balances from Base again with nothing shown while it runs: for after something was paid for outside the editor. */
  reread(): void
  /** Ask the relay for sellers again. */
  refreshNetwork(): Promise<void>

  /** Ask the wallet to switch to Base. */
  switchToBase(): Promise<void>
  /** Disconnect the wallet. The studio returns to demo mode; a running edit keeps running. */
  disconnect(): Promise<void>
  /**
   * Leave a deposit that only another wallet can withdraw, and start an empty
   * one the connected wallet can make its own. Only while the old deposit holds
   * nothing and no job is open. No transaction; the old spending key is kept.
   */
  startNewBuyer(): Promise<void>
  /**
   * Pay from the other deposit from now on. Refused while a job is open: a
   * job can only be fetched by the buyer that started it. No transaction and
   * no money moves; `buyer` becomes the chosen deposit.
   */
  setPayFrom(source: PayFrom): Promise<void>
  /** Look for the Antseed app on this computer again, and set `appFound`. */
  findApp(): Promise<void>
  /** One-time: name the connected wallet as the only one that can withdraw the deposit. One wallet transaction. */
  setOperator(): Promise<void>
  /** Let the deposits contract take exactly `amount` USDC (base units) from the wallet. One wallet transaction. */
  approve(amount: bigint): Promise<void>
  /** Move `amount` USDC (base units) from the wallet into the deposit. One wallet transaction. */
  deposit(amount: bigint): Promise<void>
  /** Send `amount` USDC (base units) of the free deposit back to the wallet. One wallet transaction. */
  withdraw(amount: bigint): Promise<void>
  /**
   * What the funding steps may do next for a typed amount (null when nothing
   * valid is typed). See src/network/funding.ts. While the wallet's balances or
   * the deposit are still being read from Base the plan has `known: false` and
   * every step is blocked with "Reading your balances from Base…".
   */
  funding(amount: bigint | null): FundingPlan
  clearError(): void

  /**
   * What a real edit would cost, or the one reason it cannot start. `offerId`
   * is a `LiveOffer.id`; leave it out for the cheapest. Synchronous and cheap:
   * call it on every change of the composer.
   */
  quote(kind: EditKind, range: TimeRange | null, resolution: string, offerId?: string | null): LiveQuoteResult
  /**
   * Start a real edit. `request.modelId` is the `LiveOffer.id` (or '' for the
   * cheapest) and `agreedUsdc` the `total` of the quote the user saw: if the
   * price is no longer that, nothing starts. On success the strip is on the
   * timeline and the work goes on in the background; watch `job`.
   */
  startEdit(request: EditRequest, agreedUsdc: bigint): Promise<StartResult>
  /** Pick a kept job back up and wait for it again. */
  resume(): Promise<void>
  /** Stop waiting. The job is kept and can be resumed; nothing is lost or charged by stopping. */
  stopWaiting(): void
  /** Give up on a kept job. It was not downloaded, so the video is not charged. Its strip becomes failed. */
  forgetJob(): void
  /** Say yes to a job the seller accepted above the quote, and download it at that price. */
  acceptPrice(): Promise<void>
  /** Say no to that price. Nothing is downloaded or charged. */
  declinePrice(): void
  /** Give up on a request that got no answer, accepting that a job may have started (it is never downloaded, so never charged). */
  clearUnanswered(): void
}

export const NO_WALLET: LiveWallet = { status: 'disconnected', address: null, chainId: null, onBase: false, walletName: null, usdc: null, eth: null, allowance: null }
export const NO_BUYER: LiveBuyer = { address: null, free: null, held: null, operator: null, creditLimit: null, minFirstDeposit: null, known: false }
export const ALL_KINDS: EditKind[] = ['prompt', 'swap-person', 'location', 'relight', 'camera', 'angle', 'upscale', 'extend']
export const NOTHING_SENT = 'Nothing was sent, so nothing was charged.'
export const DROPPED_UNPAID = 'The connection to the seller dropped before anything was sent for payment. Nothing was charged.'
export const SILENT_UNPAID = 'The seller did not answer, and nothing had been sent for payment. Nothing was charged.'
/** The line for a request that ended unanswered and unpaid: a timeout is not a dropped connection. */
export const unpaidText = (reason: string): string => (/timed out/i.test(reason) ? SILENT_UNPAID : DROPPED_UNPAID)
export const MAX_LOG_LINES = 200


export function toolStates(offers: readonly EditOffer[], live: boolean, blockerText: string | null, sellersKnown: boolean): Record<EditKind, ToolState> {
  const out = {} as Record<EditKind, ToolState>
  for (const kind of ALL_KINDS) {
    const tool = toolAvailability(kind, offers)
    const wired = LIVE_TOOLS[kind] !== undefined
    const known = { wired, offered: !wired ? false : sellersKnown ? tool.available : null }
    // A tool that is not wired says so in either mode; one that only lacks an offer says why it is not live first.
    if (tool.available) out[kind] = live ? { available: true, reason: null, ...known } : { available: false, reason: blockerText, ...known }
    else out[kind] = { available: false, reason: tool.reason === 'not-wired' || live ? tool.text : blockerText, ...known }
  }
  return out
}

/** True while a job stands in the way of a new edit. */
export function isOpen(phase: LivePhase): boolean {
  return phase !== 'delivered' && phase !== 'failed'
}

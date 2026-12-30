/**
 * `useLive`: the one contract between the Antseed network and the editor's
 * regions. It knows whether the studio is in demo or live mode, what the
 * network offers, the user's wallet and deposit, what an edit costs, and it
 * runs the one real edit that may be in flight.
 *
 * Nothing in here spends on its own. The four wallet actions each ask the
 * user's wallet to confirm one transaction; `startEdit` pays only the exact
 * amount it was called with, and only when the video is delivered.
 *
 * Everything that touches the outside world comes in through `LiveDeps`, so
 * this file runs unchanged in tests with stand-ins. The real ones are in
 * browserDeps.ts; the store the app uses is in index.ts.
 */
import { createStore } from 'zustand/vanilla'
import type { SellerSummary } from '@antseed/web-sdk'
import type { Eip1193Provider } from 'ethers'
import { buyerAddress, loadBuyerKey, retireBuyerKey } from '../network/buyerKey.ts'
import { BASE, MAX_EDIT_USDC } from '../network/config.ts'
import { SET_IN_APP, fundingPlan } from '../network/funding.ts'
import { editOffers, quoteEdit, type EditOffer } from '../network/offers.ts'
import { exact } from '../network/usdc.ts'
import {
  CreateBlockedError,
  createEdit,
  forgetJob,
  forgetUnansweredCreate,
  loadJob,
  priceAboveQuote,
  unansweredCreate,
  waitForEdit,
  type EditSession,
  type SavedJob,
} from '../network/videoEdit.ts'
import type { SentTransaction } from '../network/wallet.ts'
import { editAsset } from './assets.ts'
import { getTool } from '../studio/catalog'
import { useStudio, withLive } from '../studio/store'
import type { EditLayer, LiveEdit, LiveFailure, LivePhase, TimeRange } from '../studio/types'
import { MAX_EDIT_PROMPT_CHARACTERS, MAX_REFERENCE_CHARACTERS } from './limits.ts'
import { liveMode } from './mode.ts'
import { offersByTool } from './offers.ts'
import type { PreparedSource } from './prepare.ts'
import type { SourceOverlay } from './sourcePlan.ts'
import { sourceSpans } from './stack.ts'
import { audioChoice, quoteLive } from './quote.ts'
import { layersToRestore, moveOldVideos, sourceKey, type StoredEdit } from './results.ts'
import { createTimelineSaver } from './timelineSaver.ts'
import { buildPrompt, needsReference, takesNoPrompt } from './tools.ts'
import { NO_ACCOUNT, type WalletAccount } from './walletPort.ts'
import { reasonOf } from '../lib/errors.ts'

import {
  LIVE_JOB_KEYS,
  OtherTabError,
  NO_WALLET,
  NO_BUYER,
  NOTHING_SENT,
  unpaidText,
  MAX_LOG_LINES,
  toolStates,
  isOpen,
  type LiveClient,
  type LiveStore,
  type LiveDeps,
  type LiveAction,
  type LiveJob,
  type LiveState,
  type StudioPort,
  type PayFrom,
  PAY_FROM_STORAGE,
  APP_SEEN_STORAGE,
} from './state.ts'
import { APP_NOT_FOUND } from '../network/appBuyer.ts'
import { GENERATION_JOB_KEYS } from '../network/videoGen.ts'

function seenApp(store: { getItem(key: string): string | null }): boolean {
  try {
    return store.getItem(APP_SEEN_STORAGE) !== null
  } catch {
    return false
  }
}

/** The remembered choice of what pays; the studio's own deposit unless the app was chosen. */
function readPayFrom(store: { getItem(key: string): string | null }): PayFrom {
  try {
    return store.getItem(PAY_FROM_STORAGE) === 'app' ? 'app' : 'studio'
  } catch {
    return 'studio'
  }
}

export { LIVE_JOB_KEYS, OtherTabError } from './state.ts'
export type { PayFrom } from './state.ts'
export { APP_SEEN_STORAGE, PAY_FROM_STORAGE } from './state.ts'
export type { LiveClient, LiveStore, LiveDeps, LiveAction, LiveNetwork, LiveWallet, LiveBuyer, LiveLogLine, LiveJob, StartRefusal, StartResult, ToolState, LiveState } from './state.ts'

/** The open video: its id in the studio, its bytes and its source key. */
interface OpenVideo {
  clipId: string
  name: string
  original: Blob
  source: string
}

/**
 * A job that is not downloaded, and so not charged, until the user says yes:
 * the seller accepted it above the agreed price, or stated no price at all, so
 * nothing confirms the agreed one. A free model has no price to confirm.
 */
const needsYes = (job: Pick<SavedJob, 'priceUsdc' | 'quotedUsdc'>) => priceAboveQuote(job) || (job.priceUsdc === null && BigInt(job.quotedUsdc) > 0n)

export function createLiveStore(getDeps: () => LiveDeps): LiveStore {
  let started = false
  let unwatch: (() => void)[] = []
  let client: LiveClient | null = null
  let buyerKey: string | null = null
  let keyLoading = false
  /** Which deposit pays. Read from storage when the store starts. */
  let source: PayFrom = 'studio'
  /** The Antseed app's buyer, once the app has been found while it is the one paying. */
  let appAddress: string | null = null
  let rawOffers: EditOffer[] = []
  let clientError: string | null = null
  let stop: AbortController | null = null
  /** True between the start of an edit (or a resume) and the moment it settles. */
  let working = false

  /** The open video, once its bytes are read. */
  let open: OpenVideo | null = null
  let opening: Promise<OpenVideo | null> | null = null
  /** The adoption of a saved job that is under way, if any. */
  let adopting: Promise<boolean> | null = null
  /** Counts seller-list reads, so an older one that answers late is dropped. */
  let listing = 0
  /** Counts the balance reads, so a late answer to an older one is dropped. */
  let reading = 0
  /** The one-time move of videos from before the asset library; every restore waits for it. */
  let moving: Promise<unknown> | null = null
  const timeline = createTimelineSaver(getDeps)

  const store = createStore<LiveState>()((set, get) => {
    const deps = getDeps
    /** The editor's state: the one the app passes, or its own studio store. */
    const editor = (): StudioPort => getDeps().studio ?? useStudio

    function recompute() {
      const state = get()
      const next = liveMode({
        walletConnected: state.wallet.status === 'connected' && state.wallet.address !== null,
        chainId: state.wallet.chainId,
        client: state.client,
        clientError,
        sellersKnown: state.network.checkedAt !== null,
        networkError: state.network.error,
      })
      const was = state.mode
      set({ ...next, tools: toolStates(rawOffers, next.mode === 'live', next.blockerText, state.network.checkedAt !== null) })
      if (was === next.mode) return
      const studio = editor().getState()
      if (next.mode === 'live') {
        // On the sample video the sample edits stay, marked as samples: they show what the room does.
        // On the user's own video every strip is a real result, so any placeholders go, in one step that can be undone.
        if (!studio.isDemo) studio.removeSampleEdits()
        studio.setWholeSeconds(true)
        void adoptSavedJob()
      } else {
        studio.setWholeSeconds(false)
      }
    }

    function say(text: string) {
      const job = get().job
      if (!job) return
      const log = [...job.log, { at: deps().now(), text }].slice(-MAX_LOG_LINES)
      set({ job: { ...job, log } })
    }

    function setJob(patch: Partial<LiveJob>) {
      const job = get().job
      if (!job) return
      const next = { ...job, ...patch }
      set({ job: next, jobOpen: isOpen(next.phase) })
    }

    /** One place where a real layer changes: the timeline, the kept truth, and the stored record. */
    async function setLayer(layerId: string | null, patch: Partial<LiveEdit>) {
      if (!layerId) return
      editor().getState().updateLiveEdit(layerId, patch)
      try {
        await deps().results.patch(layerId, (record) => (record.layer.live ? { ...record, layer: withLive(record.layer, { ...record.layer.live, ...patch }), savedAt: deps().now() } : record))
      } catch (cause) {
        say(`This browser could not save the edit's state: ${reasonOf(cause)}`)
      }
    }

    async function phase(next: LivePhase, patch: Partial<LiveJob> = {}, layer: Partial<LiveEdit> = {}) {
      setJob({ phase: next, ...patch })
      await setLayer(get().job?.layerId ?? null, { phase: next, ...layer })
    }

    async function fail(reason: string, charged: LiveFailure['charged'] = 'no') {
      say(reason)
      const failure: LiveFailure = { reason, charged }
      await phase('failed', { failure }, { failure })
    }

    async function refreshAccount() {
      const { wallet } = get()
      const buyer = get().buyer.address
      const { chain } = deps()
      // Two reads can overlap (a wallet event, then the read after a deposit): only the one asked for last is shown, so an older answer that comes late never puts an old balance back.
      const asked = ++reading
      const [account, balances] = await Promise.all([
        buyer ? chain.readBuyerAccount(buyer) : null,
        wallet.address ? chain.readWalletBalances(wallet.address) : null,
      ])
      if (asked !== reading) return
      // The wallet may have changed while the chain was read; never show one wallet's balance under another's address.
      const now = get()
      if (account && now.buyer.address === buyer) {
        set({ buyer: { address: buyer, free: account.available, held: account.reserved, operator: account.operator, creditLimit: account.creditLimit, minFirstDeposit: account.minFirstDeposit, known: true } })
      }
      if (balances && get().wallet.address === wallet.address) {
        set({ wallet: { ...get().wallet, usdc: balances.usdc, eth: balances.eth, allowance: balances.allowance } })
      }
    }

    async function quietRefresh() {
      try {
        await refreshAccount()
      } catch {
        // A balance that could not be re-read stays as it was; `refresh()` reports the failure when the user asks.
      }
    }

    async function ensureClient() {
      if (get().client === 'open' || get().client === 'opening' || get().client === 'other-tab') return
      if (!buyerReady()) return
      set({ client: 'opening' })
      clientError = null
      recompute()
      try {
        const { app } = deps()
        client = source === 'app' && app ? await app.openClient({ onNote: say }) : await deps().openClient(buyerKey!, { onNote: say })
        set({ client: 'open' })
        recompute()
        await get().refreshNetwork()
      } catch (cause) {
        if (cause instanceof OtherTabError) set({ client: 'other-tab' })
        else {
          clientError = reasonOf(cause)
          set({ client: 'error' })
        }
        recompute()
      }
    }

    /** Records whether the app answered just now, and remembers that it has been here once it has. */
    function noteApp(found: boolean) {
      if (found && !get().appSeen) {
        try {
          deps().keyStore.setItem(APP_SEEN_STORAGE, '1')
        } catch {
          // Not remembered: the choice shows again the next time the app is found.
        }
      }
      set({ appFound: found, ...(found ? { appSeen: true } : {}) })
    }

    /** True once the buyer that pays is known: the key in this browser, or the Antseed app's address. */
    const buyerReady = (): boolean => (source === 'app' ? appAddress !== null : buyerKey !== null)

    /**
     * Makes the paying buyer known, then goes on as a connected wallet does.
     * For the studio's own deposit that is reading the buyer key (decrypting
     * it takes a moment); for the Antseed app's, finding the app. One at a time.
     */
    async function openBuyer() {
      if (keyLoading) return
      keyLoading = true
      const asked = source
      try {
        if (asked === 'app') {
          const found = (await deps().app?.find()) ?? null
          noteApp(found !== null)
          if (source !== asked) return
          if (found) {
            appAddress = found.address
            clientError = null
            set({ buyer: { ...NO_BUYER, address: found.address }, ...(get().client === 'error' ? { client: 'closed' as const } : {}) })
          } else {
            clientError = APP_NOT_FOUND
            set({ client: 'error' })
          }
        } else {
          const key = await loadBuyerKey(deps().keyStore, deps().keyVault)
          if (source !== asked) return
          buyerKey = key
          set({ buyer: { ...NO_BUYER, address: buyerAddress(key) } })
        }
      } catch (cause) {
        clientError = `This browser could not keep the buyer key: ${reasonOf(cause)}`
        set({ client: 'error' })
      } finally {
        keyLoading = false
      }
      // The wallet may have left, or changed network, while the buyer was found.
      const { wallet } = get()
      if (buyerReady() && started && wallet.status === 'connected' && wallet.address !== null) {
        void quietRefresh()
        if (wallet.onBase) void ensureClient()
      }
      recompute()
    }

    function onAccount(account: WalletAccount) {
      const before = get().wallet
      const same = before.address?.toLowerCase() === account.address?.toLowerCase()
      const connected = account.status === 'connected' && account.address !== null
      set({
        wallet: {
          status: account.status,
          address: account.address,
          chainId: account.chainId,
          onBase: connected && account.chainId === BASE.chainId,
          walletName: account.walletName,
          // Another wallet's balances are not this wallet's.
          usdc: same ? before.usdc : null,
          eth: same ? before.eth : null,
          allowance: same ? before.allowance : null,
        },
        // A transaction belongs to the wallet that sent it: another wallet, or none, is never shown its link.
        ...(same && connected ? {} : { lastTx: null }),
      })
      if (connected) {
        if (buyerReady()) {
          void quietRefresh()
          if (account.chainId === BASE.chainId) void ensureClient()
        } else void openBuyer()
      }
      recompute()
    }

    async function sessionFor(peerId: string): Promise<EditSession> {
      if (!client) throw new Error('The connection to the network is not open')
      const seller = rawOffers.find((offer) => offer.peerId === peerId)?.seller
      if (!seller) throw new Error('That seller is not listed right now. Check the network again in a minute.')
      say(`Connecting to ${seller.displayName?.trim() || 'the seller'}…`)
      // Reuses the open connection to this seller, or opens a new one if it dropped.
      return client.connect(seller)
    }

    async function loadOpenVideo(): Promise<OpenVideo | null> {
      const clip = editor().getState().clip
      if (!clip) return null
      if (open?.clipId === clip.id) return open
      const original = await deps().loadOriginal(clip)
      const source = await sourceKey(original)
      if (editor().getState().clip?.id !== clip.id) return null
      open = { clipId: clip.id, name: clip.name, original, source }
      return open
    }

    /** Put the open video's real edits back, and decide what the unfinished ones are now. */
    async function syncClip() {
      open = null
      const clip = editor().getState().clip
      if (!clip) return
      try {
        opening = loadOpenVideo()
        const video = await opening
        if (!video) return
        await moving
        const records = await deps().results.listFor(video.source)
        const settled = await Promise.all(records.map(settleRecord))
        const layers = await layersToRestore(settled, (assetId) => deps().assets.url(assetId))
        if (editor().getState().clip?.id !== video.clipId) return
        if (layers.length === 0) return
        const studio = editor().getState()
        studio.restoreLiveEdits(layers)
        // Real results are on the timeline, so the placeholders make way for them (one undoable step).
        studio.removeSampleEdits()
      } catch (cause) {
        set({ error: `Earlier results could not be read from this browser: ${reasonOf(cause)}` })
      }
    }

    /** A stored edit that was still running when the page closed: what is it now? */
    async function settleRecord(record: StoredEdit): Promise<StoredEdit> {
      const live = record.layer.live
      if (!live || live.phase === 'delivered' || live.phase === 'failed') return record
      const { keyStore, results, now } = deps()
      const job = loadJob(keyStore, LIVE_JOB_KEYS)
      const running = get().job
      // The edit this page is running right now is exactly as its record says.
      if (running?.layerId === record.id && working) return record
      let patch: Partial<LiveEdit>
      if (job?.tag === record.id) {
        const above = needsYes(job)
        patch = { phase: above ? 'price-check' : 'kept', priceUsdc: job.priceUsdc ?? job.quotedUsdc, failure: above ? null : { reason: 'The page was closed while this edit was being made. It is picked up again when you are connected.', charged: live.failure?.charged === 'yes' ? 'yes' : 'no' } }
      } else if (unansweredCreate(keyStore, LIVE_JOB_KEYS) !== null && (live.phase === 'uploading' || live.phase === 'no-answer')) {
        patch = { phase: 'no-answer', failure: { reason: 'The request for this edit got no answer before the page closed. A job may have started at the seller.', charged: 'unknown' } }
      } else {
        patch = { phase: 'failed', failure: { reason: `This edit did not start before the page closed. ${NOTHING_SENT}`, charged: 'no' } }
      }
      const next: StoredEdit = { ...record, layer: withLive(record.layer, { ...live, ...patch }), savedAt: now() }
      await results.put(next)
      return next
    }

    /**
     * The edit a job found after a reload belongs to, when the job itself does
     * not say: the stored edit still in one of `phases` (the newest, if there
     * are several), else the only such strip on the timeline.
     */
    async function editInPhase(phases: readonly LivePhase[]): Promise<string | null> {
      const records = await deps()
        .results.all()
        .catch(() => [] as StoredEdit[])
      const stored = records.filter((record) => record.layer.live && phases.includes(record.layer.live.phase)).sort((a, b) => b.layer.createdAt - a.layer.createdAt)
      if (stored.length > 0) return stored[0].id
      const strips = editor().getState().layers.filter((layer) => layer.live && phases.includes(layer.live.phase))
      return strips.length === 1 ? strips[0].id : null
    }

    /** After a reload: a remembered job (or an unanswered request) becomes the current job again, with the strip it belongs to. */
    function adoptSavedJob(): Promise<boolean> {
      // One adoption at a time: a second caller waits for the first instead of adopting the same job twice.
      adopting ??= adopt().finally(() => (adopting = null))
      return adopting
    }

    /** Resolves to true when the adopted job was also picked back up (waited for) here. */
    async function adopt(): Promise<boolean> {
      const taken = () => working || (get().job !== null && isOpen(get().job!.phase))
      if (taken()) return false
      const { keyStore, now } = deps()
      const job = loadJob(keyStore, LIVE_JOB_KEYS)
      if (job) {
        const above = needsYes(job)
        const offer = rawOffers.find((o) => o.peerId === job.sellerPeerId && o.service === job.service)
        const layerId = job.tag ?? (await editInPhase(['kept', 'price-check', 'queued', 'processing', 'downloading']))
        if (taken()) return false
        set({
          job: {
            layerId,
            phase: above ? 'price-check' : 'kept',
            jobId: job.jobId,
            sellerName: offer?.sellerName ?? `Seller ${job.sellerPeerId.slice(0, 6)}`,
            modelName: job.service,
            quotedUsdc: BigInt(job.quotedUsdc),
            acceptedUsdc: job.priceUsdc === null ? null : BigInt(job.priceUsdc),
            prepared: 1,
            bytes: 0,
            sellerStatus: null,
            log: [{ at: now(), text: `Found the job from before the reload: ${job.jobId}` }],
            failure: null,
            startedAt: job.createdAt,
          },
          jobOpen: true,
        })
        // Waiting costs nothing more, and the price was already agreed: pick it straight back up.
        if (above || get().mode !== 'live') return false
        await resumeJob()
        return true
      }
      const sentAt = unansweredCreate(keyStore, LIVE_JOB_KEYS)
      if (sentAt !== null) {
        // The marker holds only when the request was sent: the edit is the stored one that was being sent, or already reads "no answer".
        const layerId = await editInPhase(['no-answer', 'uploading'])
        if (taken()) return false
        const failure: LiveFailure = { reason: 'An earlier request got no answer and may have started a job at the seller.', charged: 'unknown' }
        set({
          job: {
            layerId,
            phase: 'no-answer',
            jobId: null,
            sellerName: '',
            modelName: '',
            quotedUsdc: 0n,
            acceptedUsdc: null,
            prepared: 1,
            bytes: 0,
            sellerStatus: null,
            log: [{ at: now(), text: 'A request from before the reload got no answer.' }],
            failure,
            startedAt: sentAt,
          },
          jobOpen: true,
        })
        // Its strip and its record say the same as the job from here on.
        await setLayer(layerId, { phase: 'no-answer', failure })
      }
      return false
    }

    /** Pick a remembered job back up: wait for it and download it. */
    async function resumeJob() {
      const job = loadJob(deps().keyStore, LIVE_JOB_KEYS)
      if (!job || working) return
      working = true
      // What was already charged stays charged, whatever goes wrong on this try.
      const charged = get().job?.failure?.charged === 'yes' ? 'yes' : 'no'
      try {
        setJob({ failure: null, error: null })
        await wait(await sessionFor(job.sellerPeerId), job)
      } catch (cause) {
        const failure: LiveFailure = { reason: `${reasonOf(cause)} The job is kept; resume later.`, charged }
        say(failure.reason)
        await phase('kept', { failure }, { failure })
      } finally {
        working = false
      }
    }

    /** The open video's id in the asset library, when `source` is the open video and it is stored there. */
    function sourceAssetOf(source: string): string | null {
      const clip = editor().getState().clip
      return open !== null && open.source === source && clip?.id === open.clipId ? (clip.sourceAssetId ?? null) : null
    }

    async function wait(session: EditSession, job: SavedJob) {
      const { keyStore, results, assets, measure, restoreSound, now, pollSeconds, sleep } = deps()
      const layerId = job.tag ?? null
      await phase('queued', { bytes: 0, failure: null }, { failure: null })
      const controller = new AbortController()
      stop = controller
      let delivered: { assetId: string; source: string | null; size: { resultWidth?: number; resultHeight?: number }; bytes: number } | null = null
      let chargedNotSaved = false
      /** The strip shows the size as it arrives, a tenth of a megabyte at a time. */
      let shownTenths = -1
      const outcome = await waitForEdit({
        session,
        job,
        store: keyStore,
        keys: LIVE_JOB_KEYS,
        signal: controller.signal,
        ...(pollSeconds === undefined ? {} : { pollSeconds }),
        ...(sleep ? { sleep } : {}),
        onEvent: (event) => {
          if (event.type === 'download') {
            if (get().job?.phase !== 'downloading') void phase('downloading')
            setJob({ bytes: event.bytes })
            const tenths = Math.floor(event.bytes / 100_000)
            if (layerId && tenths !== shownTenths) {
              shownTenths = tenths
              editor().getState().updateLiveEdit(layerId, { bytes: event.bytes })
            }
            return
          }
          say(event.text)
          const told = event.sellerStatus ?? null
          if (told) {
            const next: LivePhase = /queue|pending/.test(told) ? 'queued' : 'processing'
            setJob({ sellerStatus: told })
            if (get().job?.phase !== next) void phase(next)
          }
        },
        // The paid video goes into the asset library before the job is forgotten.
        onDelivered: async (arrived, arrivedBytes) => {
          chargedNotSaved = true
          const record = layerId ? await results.get(layerId).catch(() => null) : null
          const layer = record?.layer ?? editor().getState().layers.find((l) => l.id === layerId) ?? null
          const priceUsdc = job.priceUsdc ?? job.quotedUsdc
          // The source went without its sound. A silent result as long as the seconds it was made from gets that sound back:
          // from the open video when it is the one this edit was made from, else from that video's copy in Assets (after a
          // reload the video may not be read in yet, and another video may be open). An extension is new footage: it has no sound of ours.
          let original: Blob | null = null
          if (restoreSound && layer?.live && layer.kind !== 'extend') {
            if (open !== null && open.source === layer.live.source) original = open.original
            else if (record?.sourceAssetId && assets.bytes) original = await assets.bytes(record.sourceAssetId).catch(() => null)
          }
          const voiced = restoreSound && layer && original ? await restoreSound(arrived, original, { start: layer.fullStart, end: layer.fullEnd }).catch(() => null) : null
          if (voiced) say('The result came back silent, so the sound of those seconds was put back on it.')
          const file = voiced ?? arrived
          const bytes = voiced ? voiced.size : arrivedBytes
          const measured = measure ? await measure(file).catch(() => null) : null
          const size = measured && measured.width > 0 && measured.height > 0 ? { resultWidth: measured.width, resultHeight: measured.height } : {}
          const live: LiveEdit | null = layer?.live ? { ...layer.live, phase: 'delivered', bytes, failure: null, priceUsdc, missing: false, ...size } : null
          const asset = await assets.add(
            layer && live
              ? editAsset(withLive(layer, live), record?.sourceName ?? open?.name ?? '', file, { madeFrom: sourceAssetOf(live.source), width: measured?.width, height: measured?.height })
              : // The strip is not known (it was removed and its record lost): the paid video is kept all the same.
                { origin: 'edited', kind: 'video', blob: file, name: 'Edited video.mp4', meta: { prompt: job.prompt || null, model: job.service, priceUsdc, duration: job.seconds } },
          )
          delivered = { assetId: asset.id, source: live?.source ?? null, size, bytes }
          chargedNotSaved = false
          if (!record || !live) return
          try {
            await results.put({ ...record, assetId: asset.id, video: null, layer: withLive(record.layer, { ...live, resultId: asset.id }), savedAt: now() })
          } catch (cause) {
            say(`The video is in Assets, but this browser could not save its place on the timeline: ${reasonOf(cause)}`)
          }
        },
      })
      stop = null
      if (outcome.kind === 'delivered') {
        const kept = delivered as { assetId: string; source: string | null; size: { resultWidth?: number; resultHeight?: number }; bytes: number } | null
        // A playable address only while the video this edit belongs to is the one that is open.
        const resultUrl = kept && layerId && open !== null && open.source === kept.source ? await assets.url(kept.assetId).catch(() => null) : null
        const price = BigInt(job.priceUsdc ?? job.quotedUsdc)
        say(`Delivered: ${(outcome.bytes / 1_000_000).toFixed(2)} MB. Price ${exact(price)}. The file is in Assets.`)
        setJob({ phase: 'delivered', bytes: outcome.bytes, failure: null })
        if (layerId) {
          editor().getState().updateLiveEdit(layerId, { phase: 'delivered', resultId: kept?.assetId ?? null, resultUrl, bytes: kept?.bytes ?? outcome.bytes, failure: null, priceUsdc: price.toString(), missing: false, ...kept?.size })
        }
      } else if (outcome.kind === 'failed') {
        await fail(outcome.reason, 'no')
      } else {
        say(outcome.reason)
        const failure: LiveFailure = { reason: outcome.reason, charged: chargedNotSaved ? 'yes' : 'no' }
        await phase('kept', { failure }, { failure })
      }
      await quietRefresh()
    }

    async function run(layerId: string, offer: EditOffer, request: { prompt: string; range: TimeRange; resolution: string; referenceImage?: string }, agreed: bigint) {
      const { keyStore, prepare, assets } = deps()
      working = true
      const controller = new AbortController()
      stop = controller
      try {
        const video = (await opening) ?? (await loadOpenVideo())
        if (!video) return await fail(`The video is no longer open. ${NOTHING_SENT}`)
        // Where earlier edits lie under these seconds, the cut is made from what the picture shows there, not from the original.
        const spans = assets.bytes ? sourceSpans(editor().getState().layers.filter((layer) => layer.live?.source === video.source), request.range) : []
        const overlays: SourceOverlay[] = []
        for (const span of spans) {
          const file = await assets.bytes!(span.assetId).catch(() => null)
          if (!file) return await fail(`An earlier edit under these seconds could not be read from Assets, so this edit cannot build on it. Hide that edit to work from the original. ${NOTHING_SENT}`)
          overlays.push({ file, from: span.from, to: span.to, at: span.at })
        }
        const built = new Set(spans.map((span) => span.layerId)).size
        say(
          built === 0
            ? `Cutting ${request.range.start} s to ${request.range.end} s out of the original…`
            : `Cutting ${request.range.start} s to ${request.range.end} s, building on ${built === 1 ? 'the earlier edit' : `${built} earlier edits`} under them…`,
        )
        let prepared: PreparedSource
        try {
          prepared = await prepare(video.original, request.range, { signal: controller.signal, onProgress: (fraction) => setJob({ prepared: fraction }), ...(overlays.length > 0 ? { overlays } : {}) })
        } catch (cause) {
          return await fail(`${reasonOf(cause)} ${NOTHING_SENT}`)
        }
        if (controller.signal.aborted) return await fail(`Stopped before sending. ${NOTHING_SENT}`)
        const { plan, facts } = prepared
        say(`Source ready: ${plan.width}×${plan.height}, ${plan.seconds} s at ${plan.frameRate} frames a second, ${(facts.bytes / 1000).toFixed(0)} kB, no sound.`)

        const input = {
          prompt: request.prompt,
          seconds: plan.seconds,
          resolution: request.resolution,
          videoDataUrl: prepared.dataUrl,
          ...audioChoice(offer),
          ...(request.referenceImage ? { referenceImage: request.referenceImage } : {}),
        }
        // Price the exact request about to be sent; it must be the price the user agreed to.
        const exactQuote = quoteEdit(offer, input)
        if (!exactQuote.ok || exactQuote.usdc !== agreed) {
          return await fail(`The price changed to ${exactQuote.ok ? exact(exactQuote.usdc) : 'unknown'} before sending. ${NOTHING_SENT}`)
        }

        await phase('uploading')
        let session = await sessionFor(offer.peerId)
        say(`Sending to ${offer.sellerName}: ${offer.service}, ${plan.seconds} s${request.resolution ? `, ${request.resolution}` : ''}, agreed price ${exact(agreed)}`)
        const buyer = client
        const send = () =>
          createEdit({
            session,
            target: offer,
            sellerPeerId: offer.peerId,
            input,
            quotedUsdc: agreed,
            store: keyStore,
            keys: LIVE_JOB_KEYS,
            tag: layerId,
            now: deps().now,
            ...(buyer?.paymentSignatures ? { signatures: () => buyer.paymentSignatures!() } : {}),
          })
        let outcome = await send()
        if (outcome.kind === 'refused' && outcome.beforePayment) {
          // Nothing was signed for payment, so no paid job can exist: sending the same request once more cannot buy a second video.
          if (controller.signal.aborted) return await fail(`Stopped before the request was answered. ${unpaidText(outcome.reason)}`)
          say(`The request to ${offer.sellerName} ended without an answer before anything was sent for payment (${outcome.reason}). Connecting again and sending it once more.`)
          try {
            session = await sessionFor(offer.peerId)
          } catch (cause) {
            return await fail(`${unpaidText(outcome.reason)} The seller could not be reached again (${reasonOf(cause)}). Try again.`)
          }
          outcome = await send()
          if (outcome.kind === 'refused' && outcome.beforePayment) {
            say(`It ended without an answer again (${outcome.reason}).`)
            return await fail(`${unpaidText(outcome.reason)} That happened twice in a row. Try again.`)
          }
        }
        switch (outcome.kind) {
          case 'accepted': {
            const accepted = outcome.job.priceUsdc === null ? null : BigInt(outcome.job.priceUsdc)
            say(`Accepted. Job ${outcome.job.jobId}. Price ${accepted === null ? 'not reported' : exact(accepted)}.`)
            setJob({ jobId: outcome.job.jobId, acceptedUsdc: accepted })
            if (needsYes(outcome.job)) {
              // Delivery is what charges, so stop here: nothing is downloaded at a higher or an unstated price without a yes.
              say(accepted === null ? `The seller stated no price, so the ${exact(agreed)} you agreed to is not confirmed. Waiting for your answer.` : `The accepted price is above the ${exact(agreed)} you agreed to. Waiting for your answer.`)
              return await phase('price-check', {}, { priceUsdc: (accepted ?? agreed).toString() })
            }
            if (accepted !== null) await setLayer(layerId, { priceUsdc: accepted.toString() })
            return await wait(session, outcome.job)
          }
          case 'needs-funds': {
            await quietRefresh()
            const free = get().buyer.free
            return await fail(`The deposit does not have ${exact(agreed)} free for this edit${free === null ? '' : ` (it has ${exact(free)})`}. Add funds and try again. Nothing was charged.`)
          }
          case 'refused':
            return await fail(`The seller refused the request and no job started: ${outcome.reason}. Nothing was charged.`)
          case 'no-answer': {
            say(`The request ended without an answer (${outcome.reason}). A job may have started at the seller.`)
            const failure: LiveFailure = { reason: 'The request got no answer, so a job may have started at the seller. It is charged only if it is downloaded.', charged: 'unknown' }
            return await phase('no-answer', { failure }, { failure })
          }
        }
      } catch (cause) {
        await fail(cause instanceof CreateBlockedError ? cause.message : `${reasonOf(cause)}`)
      } finally {
        if (stop === controller) stop = null
        working = false
      }
    }

    async function walletAction(action: LiveAction, send: (provider: Eip1193Provider, wallet: string) => Promise<SentTransaction | void>, amount: bigint | null = null) {
      if (get().busy) return
      const wallet = get().wallet.address
      set({ busy: action, error: null })
      try {
        if (!wallet) throw new Error('Connect a wallet first')
        const sent = await send(await deps().wallet.provider(), wallet)
        // A transaction belongs to the wallet that sent it: when the wallet changed while it was mined, the new one is not shown its link.
        if (sent && get().wallet.address === wallet) set({ lastTx: { hash: sent.hash, action, url: `${BASE.explorerTx}${sent.hash}`, amount } })
      } catch (cause) {
        set({ error: deps().errorText(cause) })
      } finally {
        await quietRefresh()
        set({ busy: null })
      }
    }

    function onAssets(ids: ReadonlySet<string>) {
      const studio = editor().getState()
      for (const layer of studio.layers) {
        const resultId = layer.live?.resultId
        if (layer.live?.phase === 'delivered' && resultId && !ids.has(resultId)) studio.updateLiveEdit(layer.id, { resultId: null, resultUrl: null, missing: true })
      }
      const clip = studio.clip
      if (clip?.sourceAssetId && !ids.has(clip.sourceAssetId)) studio.setClipAsset(clip.id, null)
    }

    /** Store the strips' places, and tell the job when its own strip is removed or put back. */
    function saveTimeline() {
      const { clip, layers } = editor().getState()
      timeline.save(clip?.id ?? null, layers)
      // The job of a removed strip goes on, and says where its video will be.
      const job = get().job
      const removed = job?.layerId ? timeline.removed(job.layerId) : null
      if (!job || removed === null || removed === (job.stripRemoved ?? false)) return
      setJob({ stripRemoved: removed })
      if (isOpen(job.phase)) say(removed ? 'Its strip was removed from the timeline. The edit is still being made, and its video will be kept in Assets.' : 'Its strip is back on the timeline.')
    }

    return {
      mode: 'demo',
      blocker: 'no-wallet',
      blockerText: 'Connect a wallet to make real edits.',
      client: 'closed',
      network: { status: 'idle', sellers: 0, error: null, checkedAt: null },
      offers: {},
      tools: toolStates([], false, 'Connect a wallet to make real edits.', false),
      payFrom: 'studio',
      appFound: false,
      appSeen: false,
      wallet: NO_WALLET,
      buyer: NO_BUYER,
      busy: null,
      lastTx: null,
      error: null,
      job: null,
      jobOpen: false,

      start() {
        if (started) return
        started = true
        const { wallet } = deps()
        // The remembered choice stands even when the app is not running: a job it started can only be fetched through it.
        source = deps().app && readPayFrom(deps().keyStore) === 'app' ? 'app' : 'studio'
        set({ payFrom: source, appSeen: deps().app !== undefined && seenApp(deps().keyStore) })
        if (source === 'studio') void get().findApp()
        unwatch.push(wallet.watch(onAccount))
        onAccount(wallet.account() ?? NO_ACCOUNT)
        let clipId = editor().getState().clip?.id ?? null
        let layers = editor().getState().layers
        const unsubscribe = editor().subscribe((studio) => {
          const next = studio.clip?.id ?? null
          if (next !== clipId) {
            clipId = next
            void syncClip()
          }
          // The studio's state changes on every frame of playback; the strips only when they really change.
          if (studio.layers !== layers) {
            layers = studio.layers
            saveTimeline()
          }
        })
        unwatch.push(unsubscribe)
        const { assets, results, now } = deps()
        // The Assets page asks before deleting a file the editor has open or on its timeline.
        unwatch.push(
          assets.provideInUse((id) => {
            const studio = editor().getState()
            return studio.clip?.sourceAssetId === id || studio.layers.some((layer) => layer.live?.resultId === id)
          }),
        )
        // A file deleted in Assets leaves its strip with nothing to play, and the open video without a stored copy.
        void Promise.resolve(assets.watch?.(onAssets))
          .then((off) => {
            if (!off) return
            if (started) unwatch.push(off)
            else off()
          })
          .catch(() => {})
        moving = moveOldVideos(results, (input) => assets.add(input), now).catch(() => 0)
        void syncClip()
        // Offers and prices need no wallet.
        void get().refreshNetwork()
      },

      shutdown() {
        if (!started) return
        started = false
        for (const off of unwatch) off()
        unwatch = []
        stop?.abort()
        const closing = client
        client = null
        if (closing) void closing.close()
        if (get().client === 'open') set({ client: 'closed' })
        recompute()
      },

      async refresh() {
        const quiet = get().busy !== null
        if (!quiet) set({ busy: 'refresh', error: null })
        try {
          await refreshAccount()
        } catch (cause) {
          if (!quiet) set({ error: `The balances could not be read from Base: ${reasonOf(cause)}` })
        } finally {
          if (!quiet) set({ busy: null })
        }
      },

      reread: () => void quietRefresh(),

      async refreshNetwork() {
        if (!client && get().wallet.onBase && get().client !== 'opening' && get().client !== 'other-tab') {
          // Not open yet (or it failed to open): a refresh is also a retry. Opening the buyer reads the seller list itself.
          if (get().client === 'error') set({ client: 'closed' })
          // The app may have been started since it was last looked for, and a key that could not be read once (the browser's store held by another tab) is read again.
          if (!buyerReady()) await openBuyer()
          await ensureClient()
          if (client) return
        }
        // With a buyer, through it; without one, straight from the relay, which needs no wallet.
        const buyer = client
        const list = buyer ? () => buyer.sellers() : deps().listSellers
        if (!list) return
        // Two reads can overlap (one without the buyer, one through it): only the one asked for last is shown.
        const asked = ++listing
        set({ network: { ...get().network, status: 'checking' } })
        try {
          const sellers = await list()
          if (asked !== listing) return
          rawOffers = editOffers(sellers)
          set({ network: { status: 'ready', sellers: sellers.length, error: null, checkedAt: deps().now() }, offers: offersByTool(rawOffers) })
        } catch (cause) {
          if (asked !== listing) return
          set({ network: { ...get().network, status: 'error', error: reasonOf(cause) } })
        }
        recompute()
      },

      switchToBase: () => walletAction('switch-network', () => deps().wallet.switchToBase()),

      async disconnect() {
        if (get().busy) return
        set({ busy: 'disconnect', error: null })
        try {
          await deps().wallet.disconnect()
        } catch (cause) {
          set({ error: deps().errorText(cause) })
        } finally {
          set({ busy: null })
        }
      },

      async startNewBuyer() {
        const { busy, buyer, wallet, jobOpen } = get()
        // The app's deposit is the app's: the studio never replaces its buyer.
        if (busy || source === 'app' || !buyerKey || !wallet.address || get().client === 'opening') return
        // Only a buyer that another wallet holds, and only an empty one: money is never left behind.
        if (!buyer.known || !buyer.operator || buyer.operator.toLowerCase() === wallet.address.toLowerCase()) return
        if (buyer.free !== 0n || buyer.held !== 0n) return
        const { keyStore } = deps()
        // A job is fetched by the buyer that started it, on the Image and Video pages as much as in the editor.
        const waiting = [LIVE_JOB_KEYS, GENERATION_JOB_KEYS].some((keys) => loadJob(keyStore, keys) !== null || unansweredCreate(keyStore, keys) !== null)
        if (working || jobOpen || waiting) {
          set({ error: 'A job is still open with the current deposit. Let it finish first.' })
          return
        }
        set({ busy: 'new-buyer', error: null })
        try {
          // "Empty" is read from Base now, not from what this page last saw: a deposit made since, from another tab or device, would be left under a key nothing reads again.
          try {
            await refreshAccount()
          } catch (cause) {
            set({ error: `The deposit could not be read from Base, so it was left as it is: ${reasonOf(cause)}` })
            return
          }
          const read = get().buyer
          if (read.address !== buyer.address || !read.known || read.free !== 0n || read.held !== 0n) {
            set({ error: 'The current deposit is not empty. Withdraw it with the wallet that funded it first.' })
            return
          }
          if (!read.operator || read.operator.toLowerCase() === get().wallet.address?.toLowerCase()) return
          const closing = client
          client = null
          if (closing) {
            try {
              await closing.close()
            } catch {
              // A connection that would not close cleanly is dropped all the same.
            }
          }
          retireBuyerKey(keyStore)
          buyerKey = null
          clientError = null
          set({ client: 'closed', buyer: NO_BUYER })
          await openBuyer()
        } catch (cause) {
          set({ error: `The new deposit could not be started: ${reasonOf(cause)}` })
        } finally {
          set({ busy: null })
        }
      },

      async setPayFrom(next) {
        const { busy, jobOpen, wallet } = get()
        if (busy || next === source || keyLoading || get().client === 'opening') return
        if (next === 'app' && !deps().app) return
        const { keyStore } = deps()
        const waiting = [LIVE_JOB_KEYS, GENERATION_JOB_KEYS].some((keys) => loadJob(keyStore, keys) !== null || unansweredCreate(keyStore, keys) !== null)
        if (working || jobOpen || waiting) {
          set({ error: 'A job is still open with the current balance. Let it finish first.' })
          return
        }
        set({ busy: 'pay-from', error: null })
        try {
          keyStore.setItem(PAY_FROM_STORAGE, next)
          const closing = client
          client = null
          if (closing) {
            try {
              await closing.close()
            } catch {
              // A connection that would not close cleanly is dropped all the same.
            }
          }
          source = next
          buyerKey = null
          appAddress = null
          clientError = null
          // The last transaction was for the other deposit.
          set({ payFrom: next, client: 'closed', buyer: NO_BUYER, lastTx: null })
          recompute()
          if (wallet.status === 'connected' && wallet.address !== null) await openBuyer()
        } catch (cause) {
          set({ error: `The choice could not be saved in this browser: ${reasonOf(cause)}` })
        } finally {
          set({ busy: null })
        }
      },

      async findApp() {
        const found = (await deps().app?.find()) ?? null
        noteApp(found !== null)
      },

      setOperator: () =>
        walletAction('set-operator', (provider, wallet) => {
          if (source === 'app') throw new Error(SET_IN_APP)
          if (!buyerKey) throw new Error('The buyer is not ready yet')
          return deps().chain.setOperator(buyerKey, wallet, provider)
        }),

      approve: (amount) => walletAction('approve', (provider, wallet) => deps().chain.approveDeposit(wallet, amount, provider), amount),

      deposit: (amount) =>
        walletAction('deposit', (provider, wallet) => {
          const buyer = get().buyer.address
          if (!buyer) throw new Error('The buyer is not ready yet')
          return deps().chain.depositFor(buyer, wallet, amount, provider)
        }, amount),

      withdraw: (amount) =>
        walletAction('withdraw', (provider, wallet) => {
          const buyer = get().buyer
          if (!buyer.address) throw new Error('The buyer is not ready yet')
          if (buyer.free !== null && amount > buyer.free) throw new Error(`Only ${exact(buyer.free)} is free to withdraw`)
          return deps().chain.withdrawTo(buyer.address, wallet, amount, provider)
        }, amount),

      funding(amount) {
        const { wallet, buyer } = get()
        return fundingPlan({
          wallet: wallet.status === 'connected' ? wallet.address : null,
          walletChainId: wallet.chainId,
          walletUsdc: wallet.usdc ?? 0n,
          walletEth: wallet.eth ?? 0n,
          allowance: wallet.allowance ?? 0n,
          operator: buyer.operator,
          available: buyer.free ?? 0n,
          reserved: buyer.held ?? 0n,
          creditLimit: buyer.creditLimit ?? 0n,
          minFirstDeposit: buyer.minFirstDeposit ?? 0n,
          amount,
          keyElsewhere: source === 'app',
          // Until Base has answered, the zeros above are placeholders, not balances.
          known: buyer.known && wallet.usdc !== null && wallet.eth !== null && wallet.allowance !== null,
        })
      },

      clearError: () => set({ error: null }),

      quote(kind, range, resolution, offerId = null) {
        const state = get()
        return quoteLive({
          live: state.mode === 'live',
          notLiveText: state.blockerText,
          kind,
          range,
          resolution,
          offers: rawOffers,
          offerId: offerId || null,
          free: state.buyer.known ? state.buyer.free : null,
          jobOpen: state.jobOpen,
          clipDuration: editor().getState().clip?.duration ?? 0,
        })
      },

      async startEdit(request, agreedUsdc) {
        if (working) return { ok: false, reason: 'busy', text: 'Another edit is still running. One at a time.' }
        const { keyStore, results, now } = deps()
        const studio = editor().getState()
        if (!studio.clip) return { ok: false, reason: 'no-clip', text: 'Open a video first.' }
        // A job remembered from an earlier visit counts even before it is shown.
        if (loadJob(keyStore, LIVE_JOB_KEYS) || unansweredCreate(keyStore, LIVE_JOB_KEYS) !== null) {
          await adoptSavedJob()
          return { ok: false, reason: 'busy', text: 'Another edit is still open. Resume or drop it first.' }
        }
        const quoted = get().quote(request.kind, request.range, request.resolution, request.modelId || null)
        if (!quoted.ok) return quoted
        if (quoted.total !== agreedUsdc) {
          return { ok: false, reason: 'price-changed', text: `The price is now ${exact(quoted.total)}, not the ${exact(agreedUsdc)} shown. Nothing was started.` }
        }
        const prompt = buildPrompt(request.kind, request.preset, request.prompt)
        if (prompt === '' && !takesNoPrompt(request.kind)) return { ok: false, reason: 'no-prompt', text: `Describe the change${getTool(request.kind).presets.length > 0 ? ' or choose a preset' : ''}.` }
        if (prompt.length > MAX_EDIT_PROMPT_CHARACTERS) return { ok: false, reason: 'prompt-too-long', text: `The prompt can be at most ${MAX_EDIT_PROMPT_CHARACTERS.toLocaleString('en-US')} characters.` }
        if (quoted.total > MAX_EDIT_USDC) return { ok: false, reason: 'over-cap', text: 'This edit is above the limit for one edit.' }
        // One picture, and only for a tool that is nothing without it: the other tools' models take none.
        const referenceImage = needsReference(request.kind) ? request.references[0]?.url : undefined
        if (needsReference(request.kind)) {
          const label = (getTool(request.kind).referenceLabel ?? 'reference picture').toLowerCase()
          if (!referenceImage || !referenceImage.startsWith('data:image/')) return { ok: false, reason: 'no-reference', text: `Add a ${label}.` }
          if (referenceImage.length > MAX_REFERENCE_CHARACTERS) return { ok: false, reason: 'reference-too-large', text: 'That picture is too large to send with the video. Use one under 4 MB.' }
          if (!quoted.offer.offer.referenceImageField) return { ok: false, reason: 'no-offer', text: 'That model takes no picture. Choose another.' }
        }

        working = true
        let layerId: string
        try {
          const video = await loadOpenVideo()
          if (!video) {
            working = false
            return { ok: false, reason: 'no-clip', text: 'The video could not be read. Open it again.' }
          }
          const resolution = quoted.resolution
          layerId = editor().getState().placeLiveEdit(
            { ...request, resolution },
            { modelId: quoted.offer.id, modelName: quoted.offer.modelName, sellerName: quoted.offer.sellerName, priceUsdc: quoted.total, prompt, source: video.source },
          )
          const layer = editor().getState().layers.find((l) => l.id === layerId) as EditLayer
          try {
            // The record exists before anything is sent, so a delivered video always has somewhere to go.
            await results.put({ id: layerId, source: video.source, sourceName: video.name, layer, assetId: null, sourceAssetId: sourceAssetOf(video.source), onTimeline: true, savedAt: now() })
          } catch (cause) {
            const text = `This browser cannot store results (${reasonOf(cause)}), so the edit was not started. ${NOTHING_SENT}`
            editor().getState().updateLiveEdit(layerId, { phase: 'failed', failure: { reason: text, charged: 'no' } })
            working = false
            return { ok: false, reason: 'storage', text }
          }
          set({
            job: {
              layerId,
              phase: 'preparing',
              jobId: null,
              sellerName: quoted.offer.sellerName,
              modelName: quoted.offer.modelName,
              quotedUsdc: quoted.total,
              acceptedUsdc: null,
              prepared: 0,
              bytes: 0,
              sellerStatus: null,
              log: [],
              failure: null,
              startedAt: now(),
            },
            jobOpen: true,
          })
          void run(layerId, quoted.offer.offer, { prompt, range: request.range, resolution, ...(referenceImage ? { referenceImage } : {}) }, quoted.total)
          return { ok: true, layerId }
        } catch (cause) {
          working = false
          return { ok: false, reason: 'storage', text: `${reasonOf(cause)} ${NOTHING_SENT}` }
        }
      },

      async resume() {
        if (!loadJob(deps().keyStore, LIVE_JOB_KEYS) || working) return
        // Adopting a job that was simply kept already picks it back up.
        // A job waiting for a yes is downloaded by `acceptPrice` alone.
        if (get().job?.phase === 'price-check') return
        if (!get().job) {
          if (await adoptSavedJob()) return
          // A job the seller priced above the quote, or stated no price for, waits for a yes (`acceptPrice`), never downloaded on the way in.
          if (get().job?.phase === 'price-check') return
        }
        await resumeJob()
      },

      stopWaiting() {
        if (get().job?.error) setJob({ error: null })
        stop?.abort()
      },

      forgetJob() {
        const job = get().job
        if (working || !job || (job.phase !== 'kept' && job.phase !== 'price-check')) return
        setJob({ error: null })
        forgetJob(deps().keyStore, LIVE_JOB_KEYS)
        // A video that was downloaded and then could not be stored is charged: dropping it does not undo that.
        if (job.failure?.charged === 'yes') void fail('You dropped this edit. Its video had already been downloaded, so it was charged.', 'yes')
        else void fail('You dropped this edit before it was downloaded, so the video is not charged. The seller releases what it held when the job ends on its side.')
      },

      async acceptPrice() {
        const saved = loadJob(deps().keyStore, LIVE_JOB_KEYS)
        const job = get().job
        if (working || !saved || job?.phase !== 'price-check') return
        const price = BigInt(saved.priceUsdc ?? saved.quotedUsdc)
        if (price > MAX_EDIT_USDC) return setJob({ error: `The seller's price is ${exact(price)}, above the limit of ${exact(MAX_EDIT_USDC)} for one edit. Decline it.` })
        setJob({ error: null })
        say(`You agreed to ${exact(price)}.`)
        await resumeJob()
      },

      declinePrice() {
        const job = get().job
        if (working || job?.phase !== 'price-check') return
        setJob({ error: null })
        forgetJob(deps().keyStore, LIVE_JOB_KEYS)
        void fail(`You declined the ${job.acceptedUsdc === null ? 'unconfirmed' : 'higher'} price. Nothing was downloaded, so the video is not charged.`)
      },

      clearUnanswered() {
        const job = get().job
        if (working || job?.phase !== 'no-answer') return
        setJob({ error: null })
        forgetUnansweredCreate(deps().keyStore, LIVE_JOB_KEYS)
        void fail('The request got no answer and was cleared. If a job did start, it is never downloaded, so it is not charged.')
      },
    }
  })

  return Object.assign(store, {
    buyerClient(): LiveClient | null {
      const buyer = client
      if (!buyer || store.getState().client !== 'open') return null
      return {
        sellers: () => buyer.sellers(),
        connect: (seller: SellerSummary) => buyer.connect(seller),
        // The editor owns the buyer: code that shares it cannot close it.
        close: () => {},
        ...(buyer.paymentSignatures ? { paymentSignatures: () => buyer.paymentSignatures!() } : {}),
      }
    },
  })
}

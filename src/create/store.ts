/**
 * The state of the Image and Video pages: what the network offers, what the
 * user is composing, and what is being made right now. Finished results are
 * not kept here: they go to the shared asset library (`src/library`), and the
 * pages read them from there, so the Assets page shows the same files.
 *
 * Everything from outside (the backend, the clock, the browser's media APIs,
 * the wallet and funding windows) is handed in, so the whole flow runs in a
 * test. The library is reached through its own plain functions; a test
 * connects one in memory.
 *
 * The rules about money live here, where the click is handled:
 * - nothing is asked of the backend except from `generateImages` and
 *   `generateVideo`, and those act only when the button they drive says
 *   "generate" (see `generateButton`);
 * - the price sent along is the one the plan showed, never one worked out again;
 * - a result is written to the library BEFORE its job is forgotten, so nothing
 *   paid for exists only in memory. When the library refuses it, the result
 *   stays on the page, says so, and can be downloaded or saved again;
 * - a video accepted above the quoted price is held until the user says yes.
 */
import { createStore, type StoreApi } from 'zustand/vanilla'
import { addAsset, assetBytes, downloadName, getAsset, inUse, listAssets, provideInUse, removeAssets, startLibrary, type Asset, type Described, type SourceMode } from '../library'
import type { KeyValueStore } from '../network/buyerKey'
import { MAX_VIDEO_REFERENCES, VIDEO_MODES, type ImageOffer, type VideoGenOffer, type VideoMode } from '../network/generationOffers'
import { IMAGE_SIZES, MAX_IMAGE_REFERENCES, referenceSlot } from '../network/imageRequest'
import { exact } from '../network/usdc'
import { CreateBlockedError, priceAboveQuote, type SavedJob } from '../network/videoEdit'
import { paidSeconds } from '../network/videoGenRequest'
import type { AccountFacts, GenerationBackend, VideoPending } from './backend'
import {
  EMPTY_IMAGE_DRAFT,
  EMPTY_VIDEO_DRAFT,
  VIDEO_MODE_COPY,
  familiesIn,
  familyForFirstFrame,
  familyForReferenceVideo,
  imageView,
  planImage,
  planVideo,
  videoView,
  type Clip,
  type Frame,
  type ImageDraft,
  type LiveFacts,
  type VideoDraft,
} from './compose'
import { groupFamilies, visibleFamilies, type OfferFamily } from './families'
import type { CreateKind, CreateNotes, JobNote, ResultSettings } from './notes'
import { WAITING_FOR_WALLET } from './publicBackend'
import { reasonOf } from '../lib/errors'
import { MAX_GENERATION_USDC } from '../network/config'

export interface CreateDeps {
  /** What the pages run on until a buyer is attached: `publicBackend(…)`. */
  backend: GenerationBackend
  /** The pages' own small store: the video being made, and each result's settings. */
  notes: CreateNotes
  now(): number
  newId(): string
  /** Object URLs for a result that is only in memory. */
  url: { create(blob: Blob): string; revoke(url: string): void }
  /** The pixel size, length and poster of a file: the library's `describeInBrowser`. Never throws. */
  describe(blob: Blob, kind: CreateKind): Promise<Described>
  toDataUrl(blob: Blob): Promise<string>
  /** Ready a video or a sound file for a request (`media.ts`). Each throws the one plain reason a file cannot be sent. */
  readClip(blob: Blob): Promise<{ file: Blob; seconds: number; width: number; height: number }>
  readSound(blob: Blob): Promise<{ file: Blob; seconds: number }>
  /**
   * A silent result with its source video's sound copied onto it
   * (`restoreSound` in `src/media/sound.ts`), or null when the result is to be
   * left as it is. Never throws. Left out, results are kept as they arrive.
   */
  restoreSound?(result: Blob, original: Blob): Promise<Blob | null>
  /** Why the studio cannot buy right now: `useLive`'s blocker. */
  live(): LiveFacts
  /** Remembers the "Show adult models" switch (`localStorage`), or null when there is nowhere. */
  prefs: KeyValueStore | null
  /** The top bar's windows: `useUi`'s `requestConnect` and `openFunding`. */
  ask: { connect(): void; fund(shortBy: bigint): void }
}

/** Where a result that is being made stands. */
export interface Progress {
  phase: 'sending' | 'queued' | 'making' | 'downloading'
  /** Bytes of the video received so far. */
  bytes: number
  /** The seller's own last word, when it gave one. */
  text: string | null
}

/**
 * Something on the page that is not a file in the library: a result being
 * made, one that failed, a video job that is kept but not being waited for,
 * or a result that was made and could not be stored. Entries live in memory;
 * only the video job is remembered across a reload.
 */
export interface Entry {
  id: string
  kind: CreateKind
  /**
   * `making`: asked for, not here yet. `failed`: over without a file.
   * `held`: a video job that is kept; `hold` says why. `unsaved`: made, but the
   * library could not store it; `file` has it.
   */
  status: 'making' | 'failed' | 'held' | 'unsaved'
  prompt: string
  /** The model family as the menus name it, and the model id that was sent. */
  family: string
  service: string
  sellerName: string
  sellerPeerId: string
  /** USDC base units as a decimal string: the price on the button, or the price the seller accepted. */
  priceUsdc: string
  /** Whether money moved. `maybe`: the request left and no answer came back. */
  charged: 'yes' | 'no' | 'maybe'
  /** Pixels asked for, when known. */
  width: number | null
  height: number | null
  /** Seconds asked for, for a video. */
  duration: number | null
  createdAt: number
  /** The library picture a video starts from, or null. */
  madeFrom: string | null
  settings: ResultSettings
  /** Why it failed, is held or is unsaved, in plain words. */
  note: string | null
  /** For `held`: `price` waits for a yes to a higher price; `kept` can be resumed. */
  hold: 'price' | 'kept' | null
  progress: Progress | null
  /** For `unsaved`: the result itself, from memory. */
  file: { blob: Blob; url: string; name: string } | null
}

export interface Catalog {
  state: 'loading' | 'ready' | 'error'
  error: string | null
  image: OfferFamily<ImageOffer>[]
  video: OfferFamily<VideoGenOffer>[]
}

export interface CreateState {
  backend: GenerationBackend
  catalog: Catalog
  /** The relay answers but has found no seller yet. Kept by `src/app/sellerWatch.ts`, which reads the list again when it has. */
  searching: boolean
  account: AccountFacts
  pending: VideoPending
  image: ImageDraft
  video: VideoDraft
  /** Newest first. Finished results are not here: they are assets in the library. */
  entries: Entry[]
  /** True while this page's requests are leaving. */
  busy: Record<CreateKind, boolean>
  /** The last thing that went wrong on a page before any request was sent. */
  notice: Record<CreateKind, string | null>
  /** Something the page did on its own and should say: "Prompt and model copied from …". */
  said: Record<CreateKind, string | null>
  /** Whether adult-marked models are listed. Off unless the user turned it on. */
  showAdult: boolean
  /** The doubtful paid picture request the user has clicked once for (`ImagePlan.confirmKey`), or null. */
  confirming: string | null
  /** The paid requests this browser has had made, by `repeatKey`, with when (epoch ms): what the button asks a second click for. Kept across visits. */
  made: Record<string, number>
  /** Picture requests the user agreed to repeat in this visit; those are not asked about again. */
  again: string[]
  /** The library asset open in the large preview. */
  previewId: string | null

  /** Open the library, read the offers and pick up a remembered job. Call when a page first shows; safe to call again. */
  start(): Promise<void>
  /** Read the offers, the account and the pending job again. */
  refresh(): Promise<void>
  /** Read only the account (the free deposit) and the pending job again: cheap, for when the deposit changed. */
  readAccount(): Promise<void>
  /** Swap what the pages run on. App code uses `attachLive` and `detachLive` (see `index.ts`), which call this. */
  useBackend(backend: GenerationBackend): Promise<void>

  setImage(change: Partial<ImageDraft>): void
  setVideo(change: Partial<VideoDraft>): void
  /** Use a picture file as the first or last frame. It is added to the library as an upload. */
  setFrame(which: 'firstFrame' | 'lastFrame', file: Blob | null, name?: string): Promise<void>
  /** Switch what the Video page makes. The seller is chosen again: another mode has other offers. */
  setMode(mode: VideoMode): void
  /** Use a video file as the video to work on, or as a reference. It is added to the library as an upload, and sent without its sound. */
  setClip(which: 'sourceVideo' | 'referenceVideo', file: Blob | null, name?: string): Promise<void>
  /** The same from a library video. True when it is set. */
  useAssetAsClip(which: 'sourceVideo' | 'referenceVideo', assetId: string): Promise<boolean>
  /** A library video as the video that guides a clip. On a model that takes none, the page moves to a Reference model that does. True when it is set. */
  useAsReferenceVideo(assetId: string): Promise<boolean>
  /** Use an MP3 or WAV file as the sound a video follows. It is held by the page only; the library keeps no sound. */
  setSoundTrack(file: Blob | null, name?: string): Promise<void>
  /** A picture from the library, or a file just chosen, as a reference for the next video. True when it was added. */
  addVideoReference(source: string | Blob, name?: string): Promise<boolean>
  removeVideoReference(index: number): void
  setShowAdult(on: boolean): void

  /** What the big button does: open the wallet's connect window, open funding, arm a confirmation, or generate. */
  press(kind: CreateKind): Promise<void>
  generateImages(): Promise<void>
  generateVideo(): Promise<void>
  /** Wait again for a kept job, or accept a job the seller priced above the quote. */
  resumeVideo(id: string): Promise<void>
  /** Stop waiting for a video that is being made. The job is kept: it can be resumed or given up from there. */
  pauseVideo(id: string): void
  /** Give up a held job. Its video is never downloaded, so never charged. */
  forgetVideo(id: string): void
  /** Accept that an unanswered create may have started a video nobody can find. */
  clearUnanswered(): void
  /** Try again to put an unsaved result in the library. */
  saveAgain(id: string): Promise<void>
  /** Take a failed or unsaved entry off the page. An unsaved file is gone for good. */
  dismiss(id: string): void
  /** Put a failed entry's prompt and settings back in its composer. Returns the page to show. */
  retry(id: string): CreateKind | null

  /** Put a library result's prompt, model and settings back in its composer. Returns the page to show. */
  reuse(assetId: string): Promise<CreateKind | null>
  /**
   * Make a library picture the first frame of a new video, on a model that
   * takes one. True when it is set. `stay` keeps the page's mode and model: the
   * picture was picked for a slot the page already shows.
   */
  useAsFirstFrame(assetId: string, stay?: boolean): Promise<boolean>
  /** A picture from the library as the last frame, without storing it again. */
  useAsLastFrame(assetId: string): Promise<boolean>
  /**
   * Make a library video the one the Video page works on, in the given mode
   * (edit, extend, lip sync or upscale), on a model that takes a video. True
   * when it is in place. Refused when no seller lists a model for the mode.
   */
  useAsSource(assetId: string, mode: SourceMode): Promise<boolean>
  /** Copy a library file's prompt and model into the Image composer. True when something was copied. */
  copyFromAsset(assetId: string): Promise<boolean>
  /**
   * Take a library picture to the Image composer as one to work from, moving to
   * a model that takes one when the model in use does not. When no seller's
   * model takes a picture, its prompt and model are copied instead. True when
   * the picture was added or something was copied.
   */
  workFromAsset(assetId: string): Promise<boolean>
  /** Add a library picture to the Image composer as one to work from. True when it was added. */
  addReference(assetId: string): Promise<boolean>
  removeReference(index: number): void
  /** Delete a result from the library. */
  remove(assetId: string): Promise<void>
  openPreview(assetId: string | null): void
}

export const SHOW_ADULT_KEY = 'antseed-studio.show-adult-models'
/** Where the requests already paid for are remembered, so a repeat is noticed after a reload too. */
export const MADE_KEY = 'antseed-studio.made-requests'
/** How many are remembered. The oldest are dropped first. */
export const MADE_LIMIT = 300
const MAX_FRAME_BYTES = 8 * 1024 * 1024
const FRAME_LIMIT = `${MAX_FRAME_BYTES / (1024 * 1024)} MB`
const FRAME_TYPES = /^image\/(png|jpeg|webp)$/
const NOT_REMEMBERED = 'This job is no longer remembered in this browser. Nothing was downloaded, so nothing was charged.'

/** A sentence, whether or not the seller ended its own. */
const sentence = (text: string) => (/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`)
/**
 * Whether the user already said yes to this job's higher price. Only a note
 * written for this job without a hold says so: a note that was never saved, or
 * cannot be read, means the question is asked again.
 */
const agreedTo = (note: JobNote | null, id: string) => note?.id === id && note.hold !== 'price'
/**
 * A job that is not downloaded, and so not charged, until the user says yes:
 * the seller accepted it above the price on the button, or said no price at
 * all, so nothing confirms the button's. A free model has no price to confirm.
 */
const needsYes = (job: SavedJob) => priceAboveQuote(job) || (job.priceUsdc === null && BigInt(job.quotedUsdc) > 0n)
const abovePriceNote = (job: SavedJob) =>
  job.priceUsdc === null
    ? `The seller took the job without stating its price, so the ${exact(BigInt(job.quotedUsdc))} on the button is not confirmed. Nothing is downloaded or charged unless you accept.`
    : `The seller accepted at ${exact(BigInt(job.priceUsdc))}, above the ${exact(BigInt(job.quotedUsdc))} on the button. Nothing is downloaded or charged unless you accept.`
/** The id of the entry a saved job belongs to. */
const entryIdOf = (job: SavedJob) => job.tag ?? `job_${job.jobId}`

/** A file name from the prompt: its first words, on one line. */
export function resultName(prompt: string, kind: CreateKind): string {
  const words = prompt.replace(/\s+/g, ' ').trim()
  if (!words) return kind === 'image' ? 'Picture' : 'Video'
  if (words.length <= 60) return words
  const cut = words.slice(0, 60)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 30)).trimEnd()}…`
}

export function createCreateStore(deps: CreateDeps): StoreApi<CreateState> {
  const { notes, now, newId, url, describe, toDataUrl, readClip, readSound, live, prefs, ask } = deps
  let started: Promise<void> | null = null
  /** Jobs being waited for, by entry id, so one is never waited for twice, and the way to stop each. */
  const waiting = new Map<string, AbortController>()
  /** Goes up with every backend swap, so a wait that ends after one knows to look again. */
  let epoch = 0
  /** A first frame arrived before the offers did: its model is checked once they are read. */
  let frameNeedsModel: { name: string; stay: boolean } | null = null

  const readShowAdult = () => {
    try {
      return prefs?.getItem(SHOW_ADULT_KEY) === '1'
    } catch {
      return false
    }
  }

  const readMade = (): Record<string, number> => {
    try {
      const read: unknown = JSON.parse(prefs?.getItem(MADE_KEY) ?? '{}')
      if (typeof read !== 'object' || read === null || Array.isArray(read)) return {}
      return Object.fromEntries(Object.entries(read).filter((entry): entry is [string, number] => typeof entry[1] === 'number'))
    } catch {
      return {}
    }
  }

  return createStore<CreateState>()((set, get) => {
    /** A paid request was made: remember it, so the button asks before the same one is paid for again. */
    function remember(key: string | null): void {
      if (key === null) return
      const newest = Object.entries({ ...get().made, [key]: now() }).sort((a, b) => b[1] - a[1]).slice(0, MADE_LIMIT)
      const made = Object.fromEntries(newest)
      set({ made })
      try {
        prefs?.setItem(MADE_KEY, JSON.stringify(made))
      } catch {
        // A browser that refuses the write still asks during this visit.
      }
    }

    const entry = (id: string) => get().entries.find((candidate) => candidate.id === id) ?? null
    const replace = (id: string, change: Partial<Entry>) =>
      set((state) => ({ entries: state.entries.map((current) => (current.id === id ? { ...current, ...change } : current)) }))
    const drop = (id: string) => set((state) => ({ entries: state.entries.filter((current) => current.id !== id) }))
    const push = (created: Entry) => set((state) => ({ entries: [created, ...state.entries] }))
    const fail = (id: string, note: string, charged: Entry['charged']) => replace(id, { status: 'failed', note, charged, hold: null, progress: null })
    const hold = (id: string, why: 'price' | 'kept', note: string) => replace(id, { status: 'held', hold: why, note, progress: null })
    const say = (kind: CreateKind, text: string | null) => set((state) => ({ said: { ...state.said, [kind]: text } }))
    const refuse = (kind: CreateKind, text: string) => set((state) => ({ notice: { ...state.notice, [kind]: text } }))
    const forgetNote = () => notes.setJob(null).catch(() => {})

    function blank(kind: CreateKind, offer: ImageOffer | VideoGenOffer, family: string, prompt: string, priceUsdc: bigint): Entry {
      return {
        id: newId(),
        kind,
        status: 'making',
        prompt: prompt.trim(),
        family,
        service: offer.service,
        sellerName: offer.sellerName,
        sellerPeerId: offer.peerId,
        priceUsdc: priceUsdc.toString(),
        charged: 'no',
        width: null,
        height: null,
        duration: null,
        createdAt: now(),
        madeFrom: null,
        settings: {},
        note: null,
        hold: null,
        progress: { phase: 'sending', bytes: 0, text: null },
        file: null,
      }
    }

    /** The entry of the video a note describes, as it was asked for. */
    const noteEntry = (note: JobNote): Entry => ({
      id: note.id,
      kind: 'video',
      status: 'held',
      prompt: note.prompt,
      family: note.family,
      service: note.service,
      sellerName: note.sellerName,
      sellerPeerId: note.sellerPeerId,
      priceUsdc: note.priceUsdc,
      charged: 'no',
      width: note.width,
      height: note.height,
      duration: note.duration,
      createdAt: note.createdAt,
      madeFrom: note.madeFrom,
      settings: note.settings,
      note: null,
      hold: 'kept',
      progress: null,
      file: null,
    })

    /** An entry for a remembered job: from the page's own note when it has one, else from what the job itself says. */
    function entryOf(job: SavedJob, note: JobNote | null): Entry {
      const id = entryIdOf(job)
      if (note?.id === id) return { ...noteEntry(note), priceUsdc: job.priceUsdc ?? job.quotedUsdc }
      return {
        id,
        kind: 'video',
        status: 'held',
        prompt: job.prompt,
        family: job.service,
        service: job.service,
        sellerName: `${job.sellerPeerId.slice(0, 8)}…`,
        sellerPeerId: job.sellerPeerId,
        priceUsdc: job.priceUsdc ?? job.quotedUsdc,
        charged: 'no',
        width: null,
        height: null,
        duration: job.seconds,
        createdAt: job.createdAt,
        madeFrom: null,
        settings: {},
        note: null,
        hold: 'kept',
        progress: null,
        file: null,
      }
    }

    const noteOf = (from: Entry, change: Partial<JobNote> = {}): JobNote => ({
      id: from.id,
      prompt: from.prompt,
      family: from.family,
      service: from.service,
      sellerName: from.sellerName,
      sellerPeerId: from.sellerPeerId,
      priceUsdc: from.priceUsdc,
      createdAt: from.createdAt,
      width: from.width,
      height: from.height,
      duration: from.duration,
      madeFrom: from.madeFrom,
      settings: from.settings,
      hold: null,
      note: null,
      ...change,
    })

    /**
     * Put a result in the shared library. Resolves only once it is safely
     * written; throws the library's own reason when it is not.
     */
    async function keep(from: Entry, blob: Blob, priceUsdc: string): Promise<Asset> {
      const seen = await describe(blob, from.kind).catch((): Described => ({ width: 0, height: 0, duration: null, poster: null }))
      const asset = await addAsset({
        origin: 'generated',
        kind: from.kind,
        blob,
        name: resultName(from.prompt, from.kind),
        meta: {
          prompt: from.prompt,
          model: from.family,
          seller: from.sellerName,
          priceUsdc,
          madeWith: from.kind === 'image' ? 'Image page' : 'Video page',
          madeFrom: from.madeFrom,
          // What the browser read from the file; what was asked for where it could not.
          width: seen.width || from.width || 0,
          height: seen.height || from.height || 0,
          duration: from.kind === 'video' ? (seen.duration ?? from.duration) : null,
          poster: seen.poster,
        },
      })
      // Only "use these settings again" depends on this; the file is already safe.
      await notes.setSettings(asset.id, from.settings).catch(() => {})
      return asset
    }

    /**
     * An edit or an upscale is made from a video sent without its sound. When
     * the result comes back silent and as long as that video, the sound is
     * copied back from the library's copy of it. Null when there is nothing to
     * add; a failure here never costs the result.
     */
    async function withSourceSound(from: Entry, video: Blob): Promise<Blob | null> {
      const { restoreSound } = deps
      const mode = from.settings.mode
      if (!restoreSound || from.kind !== 'video' || !from.madeFrom || (mode !== 'edit' && mode !== 'upscale')) return null
      try {
        const source = await getAsset(from.madeFrom)
        const original = source?.kind === 'video' ? await assetBytes(from.madeFrom) : null
        return original ? await restoreSound(video, original) : null
      } catch {
        return null
      }
    }

    /** A result the library refused: keep it on the page, from memory, and say so. */
    function unsaved(id: string, blob: Blob, priceUsdc: string, why: string): void {
      const current = entry(id)
      if (!current) return
      if (current.file) url.revoke(current.file.url)
      const what = current.kind === 'image' ? 'picture' : 'video'
      replace(id, {
        status: 'unsaved',
        priceUsdc,
        charged: BigInt(priceUsdc) > 0n ? 'yes' : 'no',
        hold: null,
        progress: null,
        note: `${sentence(why)} The ${what} is only in this tab's memory: download it now, or try saving again.`,
        file: { blob, url: url.create(blob), name: downloadName({ name: resultName(current.prompt, current.kind), mime: blob.type }) },
      })
    }

    async function refreshAccount(): Promise<void> {
      const { backend } = get()
      try {
        const account = await backend.account()
        if (get().backend === backend) set({ account, pending: backend.pendingVideo() })
      } catch {
        // The account is read again on the next refresh; a failure here changes nothing on screen.
      }
    }

    async function wait(id: string, job: SavedJob): Promise<void> {
      if (waiting.has(id)) return
      const stop = new AbortController()
      waiting.set(id, stop)
      const { backend } = get()
      const mine = epoch
      replace(id, { status: 'making', hold: null, note: null, progress: { phase: 'queued', bytes: 0, text: null } })
      const priceUsdc = job.priceUsdc ?? job.quotedUsdc
      const got: { video: Blob | null; stored: boolean } = { video: null, stored: false }
      try {
        const outcome = await backend.waitForVideo(job, {
          signal: stop.signal,
          onEvent: (event) => {
            if (event.type === 'download') replace(id, { progress: { phase: 'downloading', bytes: event.bytes, text: null } })
            else replace(id, { progress: { phase: 'making', bytes: 0, text: event.text } })
          },
          // Runs before the job is forgotten: the video is in the library first, or the job is kept.
          onDelivered: async (video) => {
            got.video = video.type ? video : new Blob([video], { type: 'video/mp4' })
            // A paid video is kept even when its entry has left the page.
            const from = entry(id) ?? entryOf(job, null)
            const voiced = await withSourceSound(from, got.video)
            if (voiced) got.video = voiced
            await keep(from, got.video, priceUsdc)
            if (voiced) say('video', 'The result came back silent, so the sound of your video was put back on it.')
            got.stored = true
          },
        })
        if (outcome.kind === 'delivered') {
          drop(id)
          await forgetNote()
        } else if (outcome.kind === 'failed') {
          fail(id, sentence(outcome.reason), 'no')
          await forgetNote()
        } else if (got.video && !got.stored) {
          unsaved(id, got.video, priceUsdc, outcome.reason)
        } else {
          hold(id, 'kept', sentence(outcome.reason))
        }
      } catch (cause) {
        hold(id, 'kept', `Waiting stopped (${reasonOf(cause)}). The job is kept.`)
      } finally {
        waiting.delete(id)
        set({ pending: get().backend.pendingVideo() })
        void refreshAccount()
        // The backend changed while this was waiting: look again, so the job is picked up or says what it waits for.
        if (mine !== epoch) void reconcile()
      }
    }

    /**
     * Bring the page in line with the video job this browser remembers. With a
     * buyer attached the job is waited for again; without one it is shown as
     * waiting for the wallet. Nothing is ever started here, only picked up.
     */
    async function reconcile(): Promise<void> {
      const { backend } = get()
      const pending = backend.pendingVideo()
      set({ pending })
      // A create is on its way: its entry and its job are being written right now.
      if (get().busy.video) return
      const note = await notes.job().catch(() => null)
      const { job } = pending

      if (!job) {
        if (note) {
          if (pending.unansweredSince !== null && !entry(note.id)) {
            push({
              ...noteEntry(note),
              status: 'failed',
              hold: null,
              charged: 'maybe',
              note: 'The page was closed before the seller answered. A video may have started there and cannot be found.',
            })
          }
          await forgetNote()
        }
        for (const current of get().entries) {
          if (current.kind === 'video' && current.status === 'held' && !waiting.has(current.id)) fail(current.id, NOT_REMEMBERED, 'no')
        }
        return
      }

      const id = entryIdOf(job)
      if (waiting.has(id)) return
      const current = entry(id)
      if (!current) push(entryOf(job, note))
      else if (current.status === 'unsaved') return
      if (!backend.connected) hold(id, 'kept', WAITING_FOR_WALLET)
      else if (needsYes(job) && !agreedTo(note, id)) hold(id, 'price', (note?.id === id ? note.note : null) ?? abovePriceNote(job))
      else void wait(id, job)
    }

    /** With a first frame in place, move to a model that takes one when the model in use does not, and say so. */
    function fitFrameModel(name: string, stay = false): void {
      const state = get()
      if (state.catalog.state !== 'ready' || !state.video.firstFrame) return
      frameNeedsModel = null
      // Put back after a reload, or picked into a slot already on the page: the mode and the model are the user's and stay.
      if (stay) return say('video', `First frame set from ${name}.`)
      const plan = planVideo(state.backend, state.catalog.video, state.video, state.showAdult)
      if (!plan.family || plan.takesFirstFrame) return say('video', `First frame set from ${name}.`)
      const other = familyForFirstFrame(state.catalog.video, state.showAdult)
      if (!other) return say('video', `First frame set from ${name}. No model on the network takes a first frame right now.`)
      set((current) => ({ video: { ...current.video, family: other.name } }))
      say('video', `${plan.family.name} takes no first frame, so the model is now ${other.name}. First frame set from ${name}.`)
    }

    function applySettings(kind: CreateKind, family: string | null, prompt: string, settings: ResultSettings): void {
      if (kind === 'image') {
        get().setImage({
          ...(family ? { family } : {}),
          prompt,
          ...(typeof settings.size === 'string' ? { size: settings.size } : {}),
          ...(typeof settings.count === 'number' ? { count: settings.count } : {}),
          ...(settings.format === 'jpeg' || settings.format === 'webp' ? { format: settings.format } : {}),
        })
      } else {
        get().setVideo({
          ...(family ? { family } : {}),
          prompt,
          ...(typeof settings.seconds === 'number' ? { seconds: settings.seconds } : {}),
          ...(typeof settings.resolution === 'string' ? { resolution: settings.resolution } : {}),
          ...(typeof settings.aspectRatio === 'string' ? { aspectRatio: settings.aspectRatio } : {}),
          ...(typeof settings.sound === 'boolean' ? { sound: settings.sound } : {}),
          ...(VIDEO_MODES.some((mode) => mode === settings.mode) ? { mode: settings.mode as VideoMode } : {}),
        })
      }
    }

    return {
      backend: deps.backend,
      catalog: { state: 'loading', error: null, image: [], video: [] },
      searching: false,
      account: { networkReachable: false, freeDepositUsdc: null },
      pending: { job: null, unansweredSince: null },
      image: EMPTY_IMAGE_DRAFT,
      video: EMPTY_VIDEO_DRAFT,
      entries: [],
      busy: { image: false, video: false },
      notice: { image: null, video: null },
      said: { image: null, video: null },
      showAdult: readShowAdult(),
      confirming: null,
      made: readMade(),
      again: [],
      previewId: null,

      start() {
        if (!started) {
          startLibrary()
          // The Assets page asks before deleting a file something still needs: a frame in the composer, or of a video being made.
          provideInUse((id) => {
            const state = get()
            return state.image.references.some((reference) => reference.sourceId === id) || state.video.firstFrame?.sourceId === id || state.video.lastFrame?.sourceId === id || state.video.sourceVideo?.sourceId === id || state.video.referenceVideo?.sourceId === id || state.video.references.some((reference) => reference.sourceId === id) || state.entries.some((current) => current.madeFrom === id && current.status !== 'failed')
          })
          // Settings of results that were deleted elsewhere (the Assets page) are of no use to anyone.
          void Promise.all([notes.settingsIds(), listAssets()])
            .then(([ids, assets]) => notes.dropSettings(ids.filter((id) => !assets.some((asset) => asset.id === id))))
            .catch(() => {})
          started = Promise.all([get().refresh(), reconcile()]).then(() => {})
        }
        return started
      },

      async refresh() {
        const { backend } = get()
        set((state) => ({ catalog: { ...state.catalog, state: state.catalog.image.length + state.catalog.video.length > 0 ? state.catalog.state : 'loading', error: null } }))
        try {
          const offers = await backend.offers()
          if (get().backend !== backend) return
          set({ catalog: { state: 'ready', error: null, image: groupFamilies('image', offers.image), video: groupFamilies('video', offers.video) } })
          if (frameNeedsModel !== null) fitFrameModel(frameNeedsModel.name, frameNeedsModel.stay)
        } catch (cause) {
          if (get().backend !== backend) return
          set({ catalog: { state: 'error', error: `The seller list could not be read (${reasonOf(cause)}).`, image: [], video: [] } })
        }
        await refreshAccount()
      },

      readAccount: refreshAccount,

      async useBackend(backend) {
        if (get().backend === backend) return
        epoch += 1
        // A wait belongs to the backend that started it. Stop it; the job is kept and is looked at again below.
        for (const stop of waiting.values()) stop.abort()
        // The offers stay on screen while they are read again: they come from the same relay either way.
        set({ backend, account: { networkReachable: false, freeDepositUsdc: null }, pending: backend.pendingVideo(), confirming: null })
        await get().refresh()
        // Also before any page has been opened: a video left waiting is picked up as soon as there is a buyer for it.
        if (get().backend === backend) await reconcile()
      },

      setImage(change) {
        // A seller is chosen for one model: under another model the choice starts again from the cheapest.
        if (change.family !== undefined && change.seller === undefined && change.family !== get().image.family) change = { ...change, seller: null }
        set((state) => ({ image: { ...state.image, ...change }, notice: { ...state.notice, image: null }, said: { ...state.said, image: null }, confirming: null }))
      },
      setVideo(change) {
        if (change.family !== undefined && change.seller === undefined && change.family !== get().video.family) change = { ...change, seller: null }
        set((state) => ({ video: { ...state.video, ...change }, notice: { ...state.notice, video: null }, said: { ...state.said, video: null } }))
      },

      async setFrame(which, file, name = 'frame') {
        if (!file) {
          // Without a first frame there is nothing for a last frame to end.
          get().setVideo(which === 'firstFrame' ? { firstFrame: null, lastFrame: null } : { lastFrame: null })
          return
        }
        if (!FRAME_TYPES.test(file.type)) return refuse('video', 'A frame must be a PNG, JPEG or WebP picture.')
        if (file.size > MAX_FRAME_BYTES) return refuse('video', `That picture is over ${FRAME_LIMIT}. Use a smaller one.`)
        try {
          const [dataUrl, seen] = await Promise.all([toDataUrl(file), describe(file, 'image')])
          // The user's own picture joins their library, so the video made from it can point back at it.
          const stored = await addAsset({ origin: 'uploaded', kind: 'image', blob: file, name, meta: { width: seen.width, height: seen.height, poster: seen.poster } }).catch(() => null)
          const frame: Frame = { dataUrl, name, width: (stored?.width ?? seen.width) || null, height: (stored?.height ?? seen.height) || null, sourceId: stored?.id ?? null }
          get().setVideo({ [which]: frame })
        } catch (cause) {
          refuse('video', `That picture could not be read (${reasonOf(cause)}).`)
        }
      },

      setMode(mode) {
        get().setVideo({ mode, seller: null })
      },

      async setClip(which, file, name = 'video') {
        if (!file) return get().setVideo({ [which]: null })
        try {
          set((state) => ({ said: { ...state.said, video: 'Reading the video…' }, notice: { ...state.notice, video: null } }))
          const [read, seen] = await Promise.all([readClip(file), describe(file, 'video')])
          // The user's own file joins their library as it is, sound and all. What is sent is the repacked copy.
          const stored = await addAsset({ origin: 'uploaded', kind: 'video', blob: file, name, meta: { width: seen.width || read.width, height: seen.height || read.height, duration: seen.duration ?? read.seconds, poster: seen.poster } }).catch(() => null)
          const clip: Clip = { dataUrl: await toDataUrl(read.file), name, seconds: read.seconds, width: read.width || null, height: read.height || null, poster: seen.poster, sourceId: stored?.id ?? null }
          get().setVideo({ [which]: clip })
        } catch (cause) {
          say('video', null)
          refuse('video', reasonOf(cause))
        }
      },

      async useAssetAsClip(which, assetId) {
        try {
          const asset = await getAsset(assetId)
          const blob = asset?.kind === 'video' ? await assetBytes(assetId) : null
          if (!asset || !blob) {
            refuse('video', 'That video is no longer in your library.')
            return false
          }
          set((state) => ({ said: { ...state.said, video: 'Reading the video…' }, notice: { ...state.notice, video: null } }))
          const read = await readClip(blob)
          const clip: Clip = { dataUrl: await toDataUrl(read.file), name: asset.name, seconds: read.seconds, width: read.width || null, height: read.height || null, poster: asset.poster ?? null, sourceId: asset.id }
          get().setVideo({ [which]: clip })
          return true
        } catch (cause) {
          say('video', null)
          refuse('video', reasonOf(cause))
          return false
        }
      },

      async useAsReferenceVideo(assetId) {
        const state = get()
        let moved: string | null = null
        if (state.catalog.state === 'ready') {
          const family = familyForReferenceVideo(state.catalog.video, state.showAdult, state.video.family)
          if (!family) {
            refuse('video', 'No model on the network takes a reference video right now.')
            return false
          }
          // A seller is chosen for one model in one mode: where either changes, it starts again from the cheapest.
          if (state.video.mode !== 'reference' || state.video.family !== family.name) {
            const before = planVideo(state.backend, state.catalog.video, state.video, state.showAdult).family?.name
            if (before && before !== family.name) moved = `${before} takes no reference video, so the model is now ${family.name}.`
            get().setVideo({ mode: 'reference', family: family.name, seller: null })
          }
        }
        if (!(await get().useAssetAsClip('referenceVideo', assetId))) return false
        // The model and with it the price changed under the user's hand: say so, as a first frame does.
        if (moved) say('video', moved)
        return true
      },

      async setSoundTrack(file, name = 'sound') {
        if (!file) return get().setVideo({ soundTrack: null })
        try {
          const read = await readSound(file)
          get().setVideo({ soundTrack: { dataUrl: await toDataUrl(read.file), name, seconds: read.seconds } })
        } catch (cause) {
          refuse('video', reasonOf(cause))
        }
      },

      async addVideoReference(source, name = 'reference') {
        try {
          let blob: Blob
          let frame: Omit<Frame, 'dataUrl'>
          if (typeof source === 'string') {
            const asset = await getAsset(source)
            const bytes = asset?.kind === 'image' ? await assetBytes(source) : null
            if (!asset || !bytes) {
              refuse('video', 'That picture is no longer in your library.')
              return false
            }
            blob = bytes
            frame = { name: asset.name, width: asset.width || null, height: asset.height || null, sourceId: asset.id }
          } else {
            blob = source
            frame = { name, width: null, height: null, sourceId: null }
          }
          if (!FRAME_TYPES.test(blob.type)) {
            refuse('video', `${frame.name} cannot be a reference: it must be a PNG, JPEG or WebP picture.`)
            return false
          }
          if (blob.size > MAX_FRAME_BYTES) {
            refuse('video', `${frame.name} is over ${FRAME_LIMIT}. Use a smaller picture as a reference.`)
            return false
          }
          if (typeof source !== 'string') {
            // The user's own picture joins their library, as a frame dropped here does.
            const seen = await describe(blob, 'image')
            const stored = await addAsset({ origin: 'uploaded', kind: 'image', blob, name, meta: { width: seen.width, height: seen.height, poster: seen.poster } }).catch(() => null)
            frame = { name, width: (stored?.width ?? seen.width) || null, height: (stored?.height ?? seen.height) || null, sourceId: stored?.id ?? null }
          }
          const dataUrl = await toDataUrl(blob)
          // Read again: another picture may have been added while this one was being read.
          const held = get().video.references
          if (frame.sourceId && held.some((reference) => reference.sourceId === frame.sourceId)) return true
          // As many as the model in use takes; before the offers are read, the number an unknown model is given.
          const state = get()
          const limit = (state.catalog.state === 'ready' ? planVideo(state.backend, state.catalog.video, state.video, state.showAdult).references?.max : null) ?? MAX_VIDEO_REFERENCES
          if (held.length >= limit) {
            refuse('video', limit === 1 ? 'This model takes one reference picture. Remove it first.' : `This model takes up to ${limit} reference pictures. Remove one first.`)
            return false
          }
          get().setVideo({ references: [...held, { ...frame, dataUrl }] })
          return true
        } catch (cause) {
          refuse('video', `That picture could not be read (${reasonOf(cause)}).`)
          return false
        }
      },

      removeVideoReference(index) {
        get().setVideo({ references: get().video.references.filter((_, at) => at !== index) })
      },

      setShowAdult(on) {
        try {
          if (on) prefs?.setItem(SHOW_ADULT_KEY, '1')
          else prefs?.removeItem(SHOW_ADULT_KEY)
        } catch {
          // The switch still works for this visit; it is just not remembered.
        }
        set({ showAdult: on, confirming: null })
      },

      async press(kind) {
        const state = get()
        if (kind === 'image') {
          const { plan, button } = imageView(state, live())
          if (button.action === 'connect') ask.connect()
          else if (button.action === 'fund') ask.fund(button.shortBy ?? 0n)
          else if (button.action === 'confirm') set({ confirming: plan.confirmKey })
          else if (button.action === 'generate') await get().generateImages()
          return
        }
        const { plan, button } = videoView({ ...state, pending: state.backend.pendingVideo() }, live())
        if (button.action === 'connect') ask.connect()
        else if (button.action === 'fund') ask.fund(button.shortBy ?? 0n)
        else if (button.action === 'confirm') set({ confirming: plan.repeatKey })
        else if (button.action === 'generate') await get().generateVideo()
      },

      async generateImages() {
        const state = get()
        const { backend } = state
        const { plan, button } = imageView(state, live())
        if (button.action !== 'generate' || !plan.offer || !plan.family || !plan.quote?.ok) return
        const { offer, family, input, count } = plan
        const each = plan.quote.each
        const asked = IMAGE_SIZES.find((size) => size.value === input.size)

        // A repeat the user has just agreed to: more of the same picture is not asked about again in this visit.
        const repeated = plan.repeatKey !== null && state.made[plan.repeatKey] !== undefined && !state.again.includes(plan.repeatKey) ? [plan.repeatKey] : []
        // The confirmation is spent with this click: the next doubtful request asks again.
        set((current) => ({ busy: { ...current.busy, image: true }, notice: { ...current.notice, image: null }, said: { ...current.said, image: null }, confirming: null, again: [...current.again, ...repeated] }))
        try {
          const ids: string[] = []
          for (let index = 0; index < count; index++) {
            const created: Entry = {
              ...blank('image', offer, family.name, input.prompt, each),
              width: asked?.width ?? null,
              height: asked?.height ?? null,
              settings: { size: input.size, count, format: input.format },
              madeFrom: state.image.references[0]?.sourceId ?? null,
            }
            push(created)
            ids.push(created.id)
          }
          // One at a time: each is its own paid request, and the first refusal for funds stops the rest unsent.
          let stopped: string | null = null
          // Newest is on top; the top one is made first.
          for (const id of [...ids].reverse()) {
            if (stopped) {
              fail(id, stopped, 'no')
              continue
            }
            replace(id, { progress: { phase: 'making', bytes: 0, text: null } })
            let outcome
            try {
              outcome = await backend.generateImage(offer, input, each)
            } catch (cause) {
              outcome = { kind: 'failed' as const, reason: `Something went wrong after the request left (${reasonOf(cause)}).`, charged: 'maybe' as const }
            }
            if (outcome.kind === 'made') {
              if (!offer.free) remember(plan.repeatKey)
              const current = entry(id)
              const priceUsdc = outcome.chargedUsdc.toString()
              try {
                // Stored first; only then does its entry leave the page.
                await keep(current ?? { ...blank('image', offer, family.name, input.prompt, each), id }, outcome.image, priceUsdc)
                drop(id)
              } catch (cause) {
                unsaved(id, outcome.image, priceUsdc, reasonOf(cause))
              }
            } else if (outcome.kind === 'needs-funds') {
              fail(id, `The deposit is too low: ${sentence(outcome.reason)} Nothing was made and nothing was charged.`, 'no')
              stopped = 'Not sent: the deposit was too low for the picture before it.'
            } else {
              // A free model cannot have charged anything, whatever happened to the answer.
              fail(id, sentence(outcome.reason), offer.free ? 'no' : outcome.charged)
            }
          }
        } finally {
          set((current) => ({ busy: { ...current.busy, image: false } }))
          void refreshAccount()
        }
      },

      async generateVideo() {
        const state = get()
        const { backend } = state
        const draft = state.video
        const { plan, button } = videoView({ ...state, pending: backend.pendingVideo() }, live())
        if (button.action !== 'generate' || !plan.offer || !plan.family || !plan.input || !plan.quote?.ok) return
        const { offer, family, input } = plan
        const quoted = plan.quote.usdc
        // Only what the plan put in the request: a file added in another mode stays in the draft and is not sent.
        const sent = {
          firstFrame: input.firstFrame ? draft.firstFrame : null,
          sourceVideo: input.sourceVideo ? draft.sourceVideo : null,
          referenceVideo: input.referenceVideo ? draft.referenceVideo : null,
          references: input.references?.length ? draft.references : [],
        }

        set((current) => ({ busy: { ...current.busy, video: true }, notice: { ...current.notice, video: null }, said: { ...current.said, video: null }, confirming: null }))
        try {
          const created: Entry = {
            ...blank('video', offer, family.name, input.prompt, quoted),
            width: (sent.sourceVideo ?? sent.firstFrame)?.width ?? null,
            height: (sent.sourceVideo ?? sent.firstFrame)?.height ?? null,
            // What it is paid by: the chosen length, or the length of the video or the sound it follows.
            duration: paidSeconds(offer, input),
            madeFrom: sent.sourceVideo?.sourceId ?? sent.firstFrame?.sourceId ?? sent.references[0]?.sourceId ?? sent.referenceVideo?.sourceId ?? null,
            settings: { mode: plan.mode, seconds: input.seconds, resolution: input.resolution, aspectRatio: input.aspectRatio, sound: input.sound },
          }
          push(created)
          const { id } = created
          let outcome
          try {
            outcome = await backend.createVideo(offer, input, quoted, id)
          } catch (cause) {
            if (cause instanceof CreateBlockedError) {
              // Nothing was sent: take the entry back and say why.
              drop(id)
              refuse('video', cause.message)
              set({ pending: backend.pendingVideo() })
              return
            }
            fail(id, `Something went wrong while the request was leaving (${reasonOf(cause)}). A video may have started at the seller.`, 'maybe')
            return
          }
          set({ pending: backend.pendingVideo() })
          if (outcome.kind === 'accepted') {
            if (quoted > 0n) remember(plan.repeatKey)
            const accepted = outcome.job.priceUsdc ?? outcome.job.quotedUsdc
            replace(id, { priceUsdc: accepted })
            const accepting = { ...created, priceUsdc: accepted }
            if (needsYes(outcome.job)) {
              const note = abovePriceNote(outcome.job)
              hold(id, 'price', note)
              await notes.setJob(noteOf(accepting, { hold: 'price', note })).catch(() => {})
            } else {
              // What the composer knew goes beside the job, so a reload shows it as it was asked for.
              await notes.setJob(noteOf(accepting)).catch(() => {})
              replace(id, { progress: { phase: 'queued', bytes: 0, text: null } })
              void wait(id, outcome.job)
            }
          } else if (outcome.kind === 'needs-funds') {
            fail(id, `The deposit is too low: ${sentence(outcome.reason)} Nothing started and nothing was charged.`, 'no')
          } else if (outcome.kind === 'refused') {
            fail(id, `${sentence(outcome.reason)} Nothing started and nothing was charged.`, 'no')
          } else {
            fail(id, `The request left and no answer came back (${outcome.reason}). A video may have started at the seller.`, 'maybe')
          }
        } finally {
          set((current) => ({ busy: { ...current.busy, video: false } }))
          void refreshAccount()
        }
      },

      async resumeVideo(id) {
        const { backend } = get()
        const { job } = backend.pendingVideo()
        const current = entry(id)
        if (!current || current.status !== 'held') return
        if (!job || entryIdOf(job) !== id) {
          fail(id, NOT_REMEMBERED, 'no')
          await forgetNote()
          return
        }
        if (!backend.connected) return hold(id, 'kept', WAITING_FOR_WALLET)
        if (current.hold === 'price') {
          const price = BigInt(job.priceUsdc ?? job.quotedUsdc)
          if (price > MAX_GENERATION_USDC) {
            return hold(id, 'price', `The seller's price is ${exact(price)}, above the limit of ${exact(MAX_GENERATION_USDC)} for one click. Give this job up: nothing is downloaded or charged.`)
          }
          // A yes to the higher price is remembered, so a reload does not ask again.
          await notes.setJob(noteOf(current)).catch(() => {})
        }
        await wait(id, job)
      },

      pauseVideo(id) {
        waiting.get(id)?.abort()
      },

      forgetVideo(id) {
        const { backend } = get()
        const current = entry(id)
        if (!current || current.status !== 'held' || waiting.has(id)) return
        const { job } = backend.pendingVideo()
        if (job && entryIdOf(job) === id) backend.forgetVideo()
        set({ pending: backend.pendingVideo() })
        void forgetNote()
        fail(id, 'You gave this job up. Its video was never downloaded, so it was not charged.', 'no')
      },

      clearUnanswered() {
        // A create still out keeps its marker: clearing it would let a second one be paid for while the first may yet be accepted.
        if (get().busy.video) return
        const { backend } = get()
        backend.forgetUnanswered()
        set((state) => ({ pending: backend.pendingVideo(), notice: { ...state.notice, video: null } }))
      },

      async saveAgain(id) {
        const current = entry(id)
        if (!current || current.status !== 'unsaved' || !current.file) return
        const { file } = current
        try {
          await keep(current, file.blob, current.priceUsdc)
        } catch (cause) {
          const what = current.kind === 'image' ? 'picture' : 'video'
          replace(id, { note: `${sentence(reasonOf(cause))} The ${what} is only in this tab's memory: download it now, or try saving again.` })
          return
        }
        url.revoke(file.url)
        drop(id)
        if (current.kind === 'video') {
          // It is in the library now, so the job that was kept to fetch it again can go.
          const { backend } = get()
          const { job } = backend.pendingVideo()
          if (job && entryIdOf(job) === id) backend.forgetVideo()
          set({ pending: backend.pendingVideo() })
          await forgetNote()
        }
      },

      dismiss(id) {
        const current = entry(id)
        if (!current || (current.status !== 'failed' && current.status !== 'unsaved')) return
        if (current.file) url.revoke(current.file.url)
        if (current.kind === 'video' && current.status === 'unsaved') {
          const { backend } = get()
          const { job } = backend.pendingVideo()
          if (job && entryIdOf(job) === id) backend.forgetVideo()
          set({ pending: backend.pendingVideo() })
          void forgetNote()
        }
        drop(id)
      },

      retry(id) {
        const current = entry(id)
        if (!current) return null
        applySettings(current.kind, current.family, current.prompt, current.settings)
        return current.kind
      },

      async reuse(assetId) {
        const asset = await getAsset(assetId).catch(() => null)
        if (!asset) return null
        const settings = (await notes.settings(assetId).catch(() => null)) ?? {}
        applySettings(asset.kind, asset.model, asset.prompt ?? '', settings)
        set({ previewId: null })
        return asset.kind
      },

      async useAsFirstFrame(assetId, stay = false) {
        try {
          const asset = await getAsset(assetId)
          const blob = asset?.kind === 'image' ? await assetBytes(assetId) : null
          if (!asset || !blob) {
            refuse('video', 'That picture is no longer in your library.')
            return false
          }
          if (!FRAME_TYPES.test(blob.type)) {
            refuse('video', `${asset.name} cannot be a first frame: it must be a PNG, JPEG or WebP picture.`)
            return false
          }
          if (blob.size > MAX_FRAME_BYTES) {
            refuse('video', `${asset.name} is over ${FRAME_LIMIT}. Use a smaller picture as the first frame.`)
            return false
          }
          const frame: Frame = { dataUrl: await toDataUrl(blob), name: asset.name, width: asset.width || null, height: asset.height || null, sourceId: asset.id }
          // The picture's own prompt is a fair place to start describing the shot, when nothing is written yet.
          // A picture sent over to be animated starts a new clip, whatever the page was last set to make.
          get().setVideo({ firstFrame: frame, lastFrame: null, ...(stay ? {} : { mode: 'create' as const }), ...(get().video.prompt || !asset.prompt ? {} : { prompt: asset.prompt }) })
          set({ previewId: null })
          if (get().catalog.state === 'ready') fitFrameModel(asset.name, stay)
          else {
            frameNeedsModel = { name: asset.name, stay }
            say('video', `First frame set from ${asset.name}.`)
          }
          return true
        } catch (cause) {
          refuse('video', `That picture could not be read (${reasonOf(cause)}).`)
          return false
        }
      },

      async useAsLastFrame(assetId) {
        try {
          const asset = await getAsset(assetId)
          const blob = asset?.kind === 'image' ? await assetBytes(assetId) : null
          if (!asset || !blob) {
            refuse('video', 'That picture is no longer in your library.')
            return false
          }
          if (!FRAME_TYPES.test(blob.type)) {
            refuse('video', `${asset.name} cannot be a last frame: it must be a PNG, JPEG or WebP picture.`)
            return false
          }
          if (blob.size > MAX_FRAME_BYTES) {
            refuse('video', `${asset.name} is over ${FRAME_LIMIT}. Use a smaller picture as the last frame.`)
            return false
          }
          // The file is in the library already: the frame points at it, and no second copy is stored.
          const frame: Frame = { dataUrl: await toDataUrl(blob), name: asset.name, width: asset.width || null, height: asset.height || null, sourceId: asset.id }
          get().setVideo({ lastFrame: frame })
          return true
        } catch (cause) {
          refuse('video', `That picture could not be read (${reasonOf(cause)}).`)
          return false
        }
      },

      async addReference(assetId) {
        try {
          const asset = await getAsset(assetId)
          const blob = asset?.kind === 'image' ? await assetBytes(assetId) : null
          if (!asset || !blob) {
            refuse('image', 'That picture is no longer in your library.')
            return false
          }
          if (!FRAME_TYPES.test(blob.type)) {
            refuse('image', `${asset.name} cannot be a reference: it must be a PNG, JPEG or WebP picture.`)
            return false
          }
          if (blob.size > MAX_FRAME_BYTES) {
            refuse('image', `${asset.name} is over ${FRAME_LIMIT}. Use a smaller picture as a reference.`)
            return false
          }
          const held = get().image.references
          if (held.some((reference) => reference.sourceId === asset.id)) return true
          if (held.length >= MAX_IMAGE_REFERENCES) {
            refuse('image', `Up to ${MAX_IMAGE_REFERENCES} reference pictures. Remove one first.`)
            return false
          }
          const reference: Frame = { dataUrl: await toDataUrl(blob), name: asset.name, width: asset.width || null, height: asset.height || null, sourceId: asset.id }
          // Read again: another picture may have been added while this one was being read.
          get().setImage({ references: [...get().image.references, reference] })
          return true
        } catch (cause) {
          refuse('image', `That picture could not be read (${reasonOf(cause)}).`)
          return false
        }
      },

      removeReference(index) {
        get().setImage({ references: get().image.references.filter((_, at) => at !== index) })
      },

      async useAsSource(assetId, mode) {
        const state = get()
        const what = VIDEO_MODE_COPY[mode].label
        if (state.catalog.state === 'ready') {
          const families = visibleFamilies(familiesIn(state.catalog.video, mode), state.showAdult)
          if (families.length === 0) {
            refuse('video', `No seller offers a model for ${what} right now.`)
            return false
          }
          const takesVideo = (family: OfferFamily<VideoGenOffer>) => family.offers.some((offer) => offer.sourceVideo !== null)
          const kept = families.find((family) => family.name === state.video.family && takesVideo(family))
          const family = kept ?? families.find(takesVideo)
          if (!family) {
            refuse('video', `No ${what} model on the network takes a video right now.`)
            return false
          }
          get().setVideo({ mode, seller: null, family: family.name })
        } else {
          // The offers are not read yet: the mode waits in the draft and holds once they are.
          get().setVideo({ mode, seller: null })
        }
        set({ previewId: null })
        if (!(await get().useAssetAsClip('sourceVideo', assetId))) return false
        say('video', `${get().video.sourceVideo?.name ?? 'The video'} is in place: ${VIDEO_MODE_COPY[mode].video.toLowerCase()}.`)
        return true
      },

      async workFromAsset(assetId) {
        const asset = await getAsset(assetId).catch(() => null)
        if (!asset || asset.kind !== 'image') {
          refuse('image', 'That picture is no longer in your library.')
          return false
        }
        const state = get()
        let moved = ''
        if (state.catalog.state === 'ready') {
          const plan = planImage(state.backend, state.catalog.image, state.image, state.showAdult)
          if (!plan.anyTakesReferences) {
            // Nothing on the network can be sent a picture: lend what the picture has, and say why it was not added.
            const copied = asset.prompt || asset.model ? await get().copyFromAsset(assetId) : false
            const copiedWords = copied ? ` ${get().said.image ?? ''}`.trimEnd() : ''
            say('image', `No image model on the network takes a picture to work from right now.${copiedWords ? `${copiedWords.replace(/\.?$/, '.')}` : ''}`)
            return copied
          }
          const takes = (family: OfferFamily<ImageOffer>) => family.offers.some((offer) => referenceSlot(offer) !== null)
          if (plan.family && !takes(plan.family)) {
            const other = visibleFamilies(state.catalog.image, state.showAdult).find(takes)
            if (other) {
              get().setImage({ family: other.name })
              moved = `${plan.family.name} takes no picture to work from, so the model is now ${other.name}. `
            }
          }
        }
        if (!(await get().addReference(assetId))) return false
        set({ previewId: null })
        say('image', `${moved}${asset.name} added as a picture to work from.`)
        return true
      },

      async copyFromAsset(assetId) {
        const asset = await getAsset(assetId).catch(() => null)
        if (!asset) {
          refuse('image', 'That file is no longer in your library.')
          return false
        }
        if (!asset.prompt && !asset.model) {
          // An upload has neither, and it is better said than hidden.
          say('image', `${asset.name} has no prompt or model to copy.`)
          return false
        }
        // Words already typed are the user's: a file picked to start from never writes over them.
        const typed = get().image.prompt.trim()
        const keepsTyped = typed !== '' && typed !== (asset.prompt ?? '').trim()
        get().setImage({ ...(asset.prompt && !keepsTyped ? { prompt: asset.prompt } : {}), ...(asset.model ? { family: asset.model } : {}) })
        if (!keepsTyped) say('image', `Prompt and model copied from ${asset.name}`)
        else say('image', asset.model ? `Model copied from ${asset.name}. Your prompt was kept.` : `Your prompt was kept: ${asset.name} has no model to copy.`)
        return true
      },

      async remove(assetId) {
        const asset = await getAsset(assetId).catch(() => null)
        // On the editor's timeline, or a frame of a video being made: deleting it would pull it out from under that.
        if (asset && inUse(assetId)) return refuse(asset.kind, `${asset.name} is in use (as a frame here, or on the editor's timeline). Remove it there first.`)
        try {
          await removeAssets(assetId)
        } catch (cause) {
          refuse(asset?.kind ?? 'image', `That file could not be deleted (${reasonOf(cause)}).`)
          return
        }
        await notes.dropSettings([assetId]).catch(() => {})
        set((state) => ({ previewId: state.previewId === assetId ? null : state.previewId }))
      },

      openPreview(assetId) {
        set({ previewId: assetId })
      },
    }
  })
}

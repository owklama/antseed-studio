import { create } from 'zustand'
import { getOffer, getTool, quoteSampleEdit, roundUsd } from './catalog'
import { DEMO_START_SECONDS, demoClip, demoHistory, demoLayers } from './demoProject'
import { addCut, assignTrack, clamp, rangesOverlap, roundTime, snapRange, snapWholeRange } from './timeline'
import type {
  Brush,
  Clip,
  CompareMode,
  EditKind,
  EditLayer,
  EditRequest,
  HistoryEntry,
  LiveEdit,
  LivePhase,
  MaskStroke,
  OpeningClip,
  Snapshot,
  StageView,
  TimeRange,
  Wallet,
} from './types'
import { newId } from '../lib/id'

/** Length of the range a tool opens with when nothing is selected yet. */
const DEFAULT_RANGE_SECONDS = 5

/** DEMO ONLY. The pretend wallet's made-up address. The real wallet is in `useLive`. */
const DEMO_ADDRESS = '0x7a3F9c2E41b8D06f5A1e94C7bD3028f6E5c1A9d4'
/** What a first connection puts in the demo wallet. */
export const DEMO_BALANCE_USD = 12

/** Shortest an edit can be trimmed to, in seconds. */
export const MIN_TRIM_SECONDS = 0.5

export const MIN_ZOOM = 1

/** The most pictures one edit can be given. */
export const MAX_EDIT_REFERENCES = 4

/** Brush width limits, as a fraction of the picture's width. */
export const MIN_BRUSH_SIZE = 0.02
export const MAX_BRUSH_SIZE = 0.3
export const DEFAULT_BRUSH_SIZE = 0.08
export const MAX_ZOOM = 12

/** A step that was undone, with the project as it was after the step, so it can be redone. */
interface RedoEntry {
  id: string
  label: string
  at: number
  after: Snapshot
}

export type AddEditResult =
  | { ok: true; layerId: string }
  | {
      ok: false
      reason: 'no-clip' | 'not-connected' | 'insufficient-funds' | 'too-short' | 'too-long' | 'no-price'
    }

export interface StudioState {
  // Project
  clip: Clip | null
  /** True while the project is the built-in demo (the Antseed trailer), not a video the user opened. */
  isDemo: boolean
  /** Set while a chosen video is being read in. The stage shows progress instead of the editor. */
  opening: OpeningClip | null
  /** One quiet line about something that did not stop the work (the opened video could not be kept in Assets, say), or null. */
  notice: string | null
  /** Sorted times where the base track is cut. */
  cuts: number[]
  layers: EditLayer[]

  // Transport
  /** Seconds from the start of the clip. */
  playhead: number
  playing: boolean

  // Selection
  /** The seconds the next edit applies to. */
  range: TimeRange | null
  /**
   * The lowest lane the selected seconds may land in. Above zero when the
   * selection was started from the plus over an edit, so the new edit stacks
   * on that edit and does not drop into a free lane beneath it.
   */
  rangeFloor: number
  selectedLayerId: string | null
  /** The tool whose composer is open. */
  activeTool: EditKind | null
  /** A tool asked for while no video was open (a Home card, or a press on a dimmed tile). It opens when a video does. */
  wantedTool: EditKind | null
  /** The brush for painting the mask of the edit being composed. Kept across tools and videos. */
  brush: Brush
  /** What has been painted for the edit being composed. Cleared when the composer opens or closes. */
  mask: MaskStroke[]

  // View
  stageView: StageView
  /** 1 fits the whole clip in the timeline; higher zooms in. */
  zoom: number
  compare: CompareMode
  /** Position of the compare divider, 0 (left) to 1 (right). */
  splitAt: number

  // Sound. Kept across videos.
  /** 0 to 1. */
  volume: number
  muted: boolean

  /**
   * True while ranges must start and end on whole seconds, which is what a real
   * network edit needs. Set by live mode (`setWholeSeconds`); while it is on,
   * `setRange` and `openTool` snap whatever they are given.
   */
  wholeSeconds: boolean

  // Money: DEMO ONLY. Pretend funds; never shown in live mode. See src/live/selectors.ts.
  /** DEMO ONLY. The pretend wallet. */
  wallet: Wallet
  /** DEMO ONLY. Pretend dollars spent on sample edits in this project. */
  spentUsd: number

  // History, oldest first
  past: HistoryEntry[]
  future: RedoEntry[]

  loadClip: (clip: Clip) => void
  closeClip: () => void
  /** Replace the project with the built-in demo: the Antseed trailer with edits already on it. */
  loadDemo: () => void
  setThumbnails: (clipId: string, thumbnails: string[]) => void
  setOpening: (opening: OpeningClip | null) => void
  /** Records where the open video sits in the asset library. Does nothing when another video has been opened since. No history. */
  setClipAsset: (clipId: string, assetId: string | null) => void
  /**
   * Puts back the cuts kept for the open video from an earlier visit. Does
   * nothing when another video has been opened since. No history: they were
   * made before any step in it, so undoing an earlier step leaves them.
   */
  restoreCuts: (clipId: string, cuts: readonly number[]) => void
  /** Sets or clears `notice`. */
  setNotice: (notice: string | null) => void

  setPlayhead: (seconds: number) => void
  setPlaying: (playing: boolean) => void
  togglePlay: () => void

  /**
   * Select seconds, or clear the selection with null. `floor` sets the lowest
   * lane the selection may land in; leave it out to keep the current one while
   * the same selection is moved or resized. Clearing resets it.
   */
  setRange: (range: TimeRange | null, floor?: number) => void
  selectLayer: (id: string | null) => void
  openTool: (kind: EditKind) => void
  closeTool: () => void
  setBrush: (brush: Partial<Brush>) => void
  addMaskStroke: (stroke: MaskStroke) => void
  /** Take back the last stroke painted. */
  undoMaskStroke: () => void
  clearMask: () => void

  setStageView: (view: StageView) => void
  setZoom: (zoom: number) => void
  setCompare: (mode: CompareMode) => void
  setSplitAt: (position: number) => void

  /** Setting a volume above zero also unmutes. */
  setVolume: (volume: number) => void
  toggleMuted: () => void

  cutAtPlayhead: () => void
  removeCut: (time: number) => void

  /** DEMO ONLY. Adds a sample edit paid with pretend funds. A real edit starts with `useLive.getState().startEdit`. */
  addEdit: (request: EditRequest) => AddEditResult
  /**
   * Put a real edit on the timeline as one undoable step, in its first phase,
   * and close the composer. Called by `useLive.startEdit` only; it sends
   * nothing and moves no money. Returns the new layer's id.
   */
  placeLiveEdit: (request: EditRequest, facts: LiveEditFacts) => string
  /**
   * Change where a real edit stands. Not an undo step. The latest facts are
   * also kept aside, so undoing and redoing around the edit never brings back
   * a stale phase. Does nothing to the timeline when the layer is not on it.
   */
  updateLiveEdit: (id: string, patch: Partial<LiveEdit>) => void
  /** Put real edits from an earlier visit back on the timeline. Not an undo step. Layers already there are left alone. */
  restoreLiveEdits: (layers: EditLayer[]) => void
  /** Remove every sample edit in one undoable step, "Removed sample edits". Returns how many were removed. */
  removeSampleEdits: () => number
  setWholeSeconds: (on: boolean) => void
  removeLayer: (id: string) => void
  toggleLayer: (id: string) => void
  /**
   * Show less (or, up to what was rendered, more) of an edit. One undoable
   * step per call, so call it when a drag ends, not while it moves. Ignored
   * when the result would be too short or would cover another edit in its row.
   */
  trimLayer: (id: string, start: number, end: number) => void
  /** Sample edits only: restarts the pretend render. Ignored for a real edit, whose retry is a new paid edit. */
  retryLayer: (id: string) => void

  undo: () => void
  redo: () => void
  /** Undo every step made after the given one, leaving that step applied. */
  undoTo: (entryId: string) => void

  /** DEMO ONLY. Connects the pretend wallet. */
  connectWallet: () => void
  /** DEMO ONLY. */
  disconnectWallet: () => void
  /** DEMO ONLY. Adds pretend dollars. */
  addFunds: (amountUsd: number) => void
}

/** What `useLive` knows about a real edit when it places it. */
export interface LiveEditFacts {
  /** The network offer's id (`peerId:provider:service`). */
  modelId: string
  modelName: string
  sellerName: string
  /** The quoted price in USDC base units. */
  priceUsdc: bigint
  /** The prompt as it is sent to the model (for Relight and Location: the preset's sentence plus the user's words). */
  prompt: string
  /** The source key of the open video. */
  source: string
}

/**
 * A real edit has no true percentage, so its bar steps with the phase. `kept`,
 * `price-check` and `no-answer` hold the bar where a waiting job would be.
 */
export const LIVE_PHASE_PROGRESS: Record<LivePhase, number> = {
  preparing: 0.05,
  uploading: 0.15,
  queued: 0.25,
  processing: 0.5,
  downloading: 0.9,
  delivered: 1,
  failed: 0,
  kept: 0.5,
  'price-check': 0.25,
  'no-answer': 0.15,
}

function statusOfPhase(phase: LivePhase): EditLayer['status'] {
  return phase === 'delivered' ? 'ready' : phase === 'failed' ? 'failed' : 'rendering'
}

/** USDC base units as a number of dollars, for showing only. */
function usdOf(baseUnits: string): number {
  return Number(baseUnits) / 1_000_000
}

/**
 * The latest facts of every real edit of the open project, by layer id.
 * History snapshots hold a real edit as it was when the step was made; on undo
 * and redo these are laid over it, so a delivered video never turns back into a
 * spinner. Emptied whenever the project changes.
 */
const liveTruth = new Map<string, LiveEdit>()

/** A real edit's layer with its `live` facts replaced, and the fields derived from them (status, progress, shown price) kept in step. */
export function withLive(layer: EditLayer, live: LiveEdit): EditLayer {
  return { ...layer, live, status: statusOfPhase(live.phase), progress: LIVE_PHASE_PROGRESS[live.phase], priceUsd: usdOf(live.priceUsdc) }
}

function withLiveTruth(layer: EditLayer): EditLayer {
  const live = liveTruth.get(layer.id)
  if (!live || !layer.live) return { ...layer }
  return withLive(layer, live)
}

const EMPTY_PROJECT = {
  clip: null,
  isDemo: false,
  opening: null,
  notice: null,
  stageView: 'edit' as StageView,
  cuts: [] as number[],
  layers: [] as EditLayer[],
  playhead: 0,
  playing: false,
  range: null,
  rangeFloor: 0,
  selectedLayerId: null,
  activeTool: null,
  wantedTool: null,
  mask: [] as MaskStroke[],
  zoom: 1,
  compare: 'final' as CompareMode,
  splitAt: 0.5,
  spentUsd: 0,
  past: [] as HistoryEntry[],
  future: [] as RedoEntry[],
}

function snapshotOf(state: Pick<StudioState, 'cuts' | 'layers'>): Snapshot {
  return { cuts: [...state.cuts], layers: state.layers.map((l) => ({ ...l })) }
}

export const useStudio = create<StudioState>()((set, get) => {
  /** Record an undoable step: remember the project as it is now, then apply the change. */
  function commit(label: string, change: Partial<StudioState>) {
    const state = get()
    const entry: HistoryEntry = { id: newId('step'), label, at: Date.now(), before: snapshotOf(state) }
    set({ ...change, past: [...state.past, entry], future: [] })
  }

  /** Put a snapshot back, dropping selections that no longer point at anything. */
  function restore(snapshot: Snapshot): Partial<StudioState> {
    const state = get()
    const stillThere = snapshot.layers.some((l) => l.id === state.selectedLayerId)
    return {
      cuts: [...snapshot.cuts],
      layers: snapshot.layers.map(withLiveTruth),
      selectedLayerId: stillThere ? state.selectedLayerId : null,
    }
  }

  return {
    ...EMPTY_PROJECT,
    wallet: { connected: false, address: null, balanceUsd: 0 },
    wholeSeconds: false,
    volume: 1,
    brush: { mode: 'paint', size: DEFAULT_BRUSH_SIZE },
    muted: false,

    loadClip: (clip) => {
      const previous = get().clip
      if (previous && previous.url !== clip.url) URL.revokeObjectURL(previous.url)
      stopAllRenders()
      liveTruth.clear()
      const wanted = get().wantedTool
      set({ ...EMPTY_PROJECT, clip, wantedTool: null })
      // The tool that was asked for before there was a video to use it on.
      if (wanted) get().openTool(wanted)
    },

    loadDemo: () => {
      const previous = get().clip
      if (previous) URL.revokeObjectURL(previous.url)
      stopAllRenders()
      liveTruth.clear()
      const wanted = get().wantedTool
      const layers = demoLayers()
      set({
        ...EMPTY_PROJECT,
        clip: demoClip(),
        isDemo: true,
        layers,
        past: demoHistory(layers),
        playhead: DEMO_START_SECONDS,
        // Result above, original below: the demo is there to show what the edits do.
        compare: 'split',
      })
      if (wanted) get().openTool(wanted)
    },

    closeClip: () => {
      const previous = get().clip
      if (previous) URL.revokeObjectURL(previous.url)
      stopAllRenders()
      liveTruth.clear()
      set({ ...EMPTY_PROJECT })
    },

    setThumbnails: (clipId, thumbnails) => {
      const clip = get().clip
      if (!clip || clip.id !== clipId) return
      set({ clip: { ...clip, thumbnails } })
    },

    setOpening: (opening) => set({ opening }),

    setClipAsset: (clipId, assetId) => {
      const { clip } = get()
      if (clip?.id === clipId) set({ clip: { ...clip, sourceAssetId: assetId } })
    },

    restoreCuts: (clipId, kept) => {
      const { clip, cuts, past, future } = get()
      if (!clip || clip.id !== clipId) return
      // Each is checked as a new cut would be: inside the video, and not on top of another.
      const withKept = (list: readonly number[]) => kept.reduce<number[]>((all, time) => (Number.isFinite(time) ? addCut(all, time, clip.duration) : all), [...list])
      const next = withKept(cuts)
      if (next.length === cuts.length) return
      set({
        cuts: next,
        past: past.map((entry) => ({ ...entry, before: { ...entry.before, cuts: withKept(entry.before.cuts) } })),
        future: future.map((entry) => ({ ...entry, after: { ...entry.after, cuts: withKept(entry.after.cuts) } })),
      })
    },

    setNotice: (notice) => set({ notice }),

    setPlayhead: (seconds) => {
      const clip = get().clip
      if (!clip) return
      set({ playhead: roundTime(clamp(seconds, 0, clip.duration)) })
    },

    setPlaying: (playing) => {
      if (!get().clip) return
      set({ playing })
    },

    togglePlay: () => {
      const { clip, playing, playhead } = get()
      if (!clip) return
      // Pressing play at the end starts over, as people expect.
      if (!playing && playhead >= clip.duration - 0.05) set({ playhead: 0, playing: true })
      else set({ playing: !playing })
    },

    setRange: (range, floor) => {
      if (range === null) return set({ range: null, rangeFloor: 0 })
      const { clip, wholeSeconds } = get()
      // In live mode a range that cannot be made whole seconds (a clip under a second) is left as given; the quote refuses it.
      const next = wholeSeconds && clip ? (snapWholeRange(range.start, range.end, clip.duration) ?? range) : range
      set({ range: next, rangeFloor: Math.max(0, floor ?? get().rangeFloor) })
    },

    selectLayer: (id) => {
      // Looking at an edit closes the composer, and with it what was painted there.
      if (id) set({ selectedLayerId: id, activeTool: null, mask: [] })
      else set({ selectedLayerId: null })
    },

    openTool: (kind) => {
      const { clip, range, playhead, wholeSeconds } = get()
      if (!clip) {
        // Nothing to work on yet: remembered, and opened when a video is.
        set({ wantedTool: kind })
        return
      }
      const snap = wholeSeconds ? snapWholeRange : snapRange
      // A tool needs seconds to work on. With nothing selected, start at the playhead.
      const next = range ?? snap(playhead, playhead + DEFAULT_RANGE_SECONDS, clip.duration)
      set({ activeTool: kind, selectedLayerId: null, range: next, mask: [] })
    },

    closeTool: () => set({ activeTool: null, mask: [] }),

    setBrush: (brush) => {
      const next = { ...get().brush, ...brush }
      set({ brush: { mode: next.mode, size: clamp(next.size, MIN_BRUSH_SIZE, MAX_BRUSH_SIZE) } })
    },

    addMaskStroke: (stroke) => {
      // A stroke is at least one point; an eraser stroke on a clean picture does nothing.
      if (stroke.points.length < 2) return
      const { mask } = get()
      if (stroke.erase && mask.length === 0) return
      set({ mask: [...mask, stroke] })
    },

    undoMaskStroke: () => set({ mask: get().mask.slice(0, -1) }),
    clearMask: () => set({ mask: [] }),

    setStageView: (stageView) => set({ stageView, playing: stageView === 'edit' ? get().playing : false }),

    setZoom: (zoom) => set({ zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM) }),
    setCompare: (compare) => set({ compare }),
    setSplitAt: (position) => set({ splitAt: clamp(position, 0, 1) }),

    setVolume: (volume) => {
      const next = clamp(volume, 0, 1)
      set({ volume: next, muted: next === 0 })
    },

    toggleMuted: () => {
      const { muted, volume } = get()
      // Unmuting at zero volume would still be silent; come back at a usable level.
      if (muted && volume === 0) set({ muted: false, volume: 0.5 })
      else set({ muted: !muted })
    },

    cutAtPlayhead: () => {
      const { clip, cuts, playhead } = get()
      if (!clip) return
      const next = addCut(cuts, playhead, clip.duration)
      if (next.length === cuts.length) return
      commit('Cut', { cuts: next })
    },

    removeCut: (time) => {
      const { cuts } = get()
      const next = cuts.filter((c) => c !== time)
      if (next.length === cuts.length) return
      commit('Remove cut', { cuts: next })
    },

    addEdit: (request) => {
      const { clip, wallet, layers, spentUsd } = get()
      if (!clip) return { ok: false, reason: 'no-clip' }
      if (!wallet.connected) return { ok: false, reason: 'not-connected' }

      const offer = getOffer(request.modelId)
      const seconds = request.range.end - request.range.start
      const result = quoteSampleEdit(offer, seconds, request.resolution)
      if (!result.ok) return { ok: false, reason: result.reason }
      const price = result.quote.totalUsd
      if (price > wallet.balanceUsd) return { ok: false, reason: 'insufficient-funds' }

      const layer: EditLayer = {
        id: newId('edit'),
        kind: request.kind,
        start: request.range.start,
        end: request.range.end,
        fullStart: request.range.start,
        fullEnd: request.range.end,
        track: assignTrack(layers, request.range, get().rangeFloor),
        prompt: request.prompt.trim(),
        preset: request.preset,
        references: request.references.slice(0, MAX_EDIT_REFERENCES),
        settings: request.settings,
        mask: request.mask,
        modelId: offer.id,
        modelName: offer.name,
        sellerName: offer.sellerName,
        resolution: request.resolution,
        priceUsd: price,
        status: 'rendering',
        progress: 0,
        enabled: true,
        createdAt: Date.now(),
      }

      commit(getTool(request.kind).label, {
        layers: [...layers, layer],
        selectedLayerId: layer.id,
        activeTool: null,
        mask: [],
        range: null,
        rangeFloor: 0,
        // Paid is paid: undoing the edit later does not refund it.
        wallet: { ...wallet, balanceUsd: roundUsd(wallet.balanceUsd - price) },
        spentUsd: roundUsd(spentUsd + price),
      })
      startRender(layer.id)
      return { ok: true, layerId: layer.id }
    },

    placeLiveEdit: (request, facts) => {
      const { layers } = get()
      const phase: LivePhase = 'preparing'
      const priceUsdc = facts.priceUsdc.toString()
      const live: LiveEdit = { priceUsdc, phase, resultId: null, resultUrl: null, bytes: 0, failure: null, source: facts.source }
      const layer: EditLayer = {
        id: newId('edit'),
        kind: request.kind,
        start: request.range.start,
        end: request.range.end,
        fullStart: request.range.start,
        fullEnd: request.range.end,
        track: assignTrack(layers, request.range, get().rangeFloor),
        prompt: facts.prompt,
        preset: request.preset,
        references: request.references.slice(0, MAX_EDIT_REFERENCES),
        settings: request.settings,
        mask: request.mask,
        modelId: facts.modelId,
        modelName: facts.modelName,
        sellerName: facts.sellerName,
        resolution: request.resolution,
        priceUsd: usdOf(priceUsdc),
        status: statusOfPhase(phase),
        progress: LIVE_PHASE_PROGRESS[phase],
        enabled: true,
        createdAt: Date.now(),
        live,
      }
      liveTruth.set(layer.id, live)
      commit(getTool(request.kind).label, {
        layers: [...layers, layer],
        selectedLayerId: layer.id,
        activeTool: null,
        mask: [],
        range: null,
        rangeFloor: 0,
      })
      return layer.id
    },

    updateLiveEdit: (id, patch) => {
      const { layers } = get()
      const known = liveTruth.get(id) ?? layers.find((l) => l.id === id)?.live
      if (!known) return
      const live: LiveEdit = { ...known, ...patch }
      liveTruth.set(id, live)
      if (!layers.some((l) => l.id === id && l.live)) return
      set({ layers: layers.map((l) => (l.id === id ? withLiveTruth(l) : l)) })
    },

    restoreLiveEdits: (restored) => {
      const { layers, past, future } = get()
      const fresh = restored.filter((layer) => layer.live && !layers.some((l) => l.id === layer.id))
      if (fresh.length === 0) return
      // These edits were made before any step in the history, so every step has them:
      // undoing a step made before they were read back must not take them off the timeline.
      let now = layers
      let before = past.map((entry) => entry.before.layers)
      let after = future.map((entry) => entry.after.layers)
      for (const layer of fresh) {
        liveTruth.set(layer.id, layer.live!)
        const everywhere = [now, ...before, ...after]
        const taken = (track: number) => everywhere.some((list) => list.some((l) => l.track === track && rangesOverlap(l, layer)))
        // The saved row may have been taken since; never lay a restored strip over another.
        let track = layer.track
        if (taken(track)) for (track = 0; taken(track); track += 1);
        const placed = { ...withLiveTruth(layer), track }
        const add = (list: EditLayer[]) => (list.some((l) => l.id === layer.id) ? list : [...list, { ...placed }])
        now = add(now)
        before = before.map(add)
        after = after.map(add)
      }
      set({
        layers: now,
        past: past.map((entry, index) => ({ ...entry, before: { ...entry.before, layers: before[index] } })),
        future: future.map((entry, index) => ({ ...entry, after: { ...entry.after, layers: after[index] } })),
      })
    },

    removeSampleEdits: () => {
      const { layers, selectedLayerId } = get()
      const samples = layers.filter((l) => !l.live)
      if (samples.length === 0) return 0
      for (const layer of samples) stopRender(layer.id)
      commit('Removed sample edits', {
        layers: layers.filter((l) => l.live),
        selectedLayerId: samples.some((l) => l.id === selectedLayerId) ? null : selectedLayerId,
      })
      return samples.length
    },

    setWholeSeconds: (on) => {
      const { clip, range, wholeSeconds } = get()
      if (on === wholeSeconds) return
      // A range already being drawn is brought onto whole seconds at once.
      const next = on && clip && range ? (snapWholeRange(range.start, range.end, clip.duration) ?? range) : range
      set({ wholeSeconds: on, range: next })
    },

    removeLayer: (id) => {
      const { layers, selectedLayerId } = get()
      const layer = layers.find((l) => l.id === id)
      if (!layer) return
      stopRender(id)
      commit(`Remove ${getTool(layer.kind).label.toLowerCase()}`, {
        layers: layers.filter((l) => l.id !== id),
        selectedLayerId: selectedLayerId === id ? null : selectedLayerId,
      })
    },

    toggleLayer: (id) => {
      const { layers } = get()
      const layer = layers.find((l) => l.id === id)
      if (!layer) return
      commit(layer.enabled ? 'Hide edit' : 'Show edit', {
        layers: layers.map((l) => (l.id === id ? { ...l, enabled: !l.enabled } : l)),
      })
    },

    trimLayer: (id, start, end) => {
      const { layers } = get()
      const layer = layers.find((l) => l.id === id)
      if (!layer) return
      const lo = roundTime(clamp(Math.min(start, end), layer.fullStart, layer.fullEnd))
      const hi = roundTime(clamp(Math.max(start, end), layer.fullStart, layer.fullEnd))
      // Rounded: 4.1 - 3.6 is a hair under 0.5 in floating point, and is still half a second.
      if (roundTime(hi - lo) < MIN_TRIM_SECONDS) return
      if (lo === layer.start && hi === layer.end) return
      const next = { start: lo, end: hi }
      // Growing back can run into an edit placed in the space a trim freed.
      if (layers.some((other) => other.id !== id && other.track === layer.track && rangesOverlap(other, next))) return
      commit('Trim edit', { layers: layers.map((l) => (l.id === id ? { ...l, ...next } : l)) })
    },

    retryLayer: (id) => {
      const { layers } = get()
      if (!layers.some((l) => l.id === id && l.status === 'failed' && !l.live)) return
      set({ layers: layers.map((l) => (l.id === id ? { ...l, status: 'rendering', progress: 0 } : l)) })
      startRender(id)
    },

    undo: () => {
      const state = get()
      const entry = state.past[state.past.length - 1]
      if (!entry) return
      const redo: RedoEntry = { id: entry.id, label: entry.label, at: entry.at, after: snapshotOf(state) }
      set({ ...restore(entry.before), past: state.past.slice(0, -1), future: [...state.future, redo] })
      resumeRenders()
    },

    redo: () => {
      const state = get()
      const entry = state.future[state.future.length - 1]
      if (!entry) return
      const undoEntry: HistoryEntry = { id: entry.id, label: entry.label, at: entry.at, before: snapshotOf(state) }
      set({ ...restore(entry.after), past: [...state.past, undoEntry], future: state.future.slice(0, -1) })
      resumeRenders()
    },

    undoTo: (entryId) => {
      const index = get().past.findIndex((e) => e.id === entryId)
      if (index === -1) return
      const steps = get().past.length - 1 - index
      for (let i = 0; i < steps; i += 1) get().undo()
    },

    connectWallet: () => {
      const { wallet } = get()
      if (wallet.connected) return
      // Keep the balance across reconnects within a session; first connect gets demo credit.
      const balanceUsd = wallet.address ? wallet.balanceUsd : DEMO_BALANCE_USD
      set({ wallet: { connected: true, address: DEMO_ADDRESS, balanceUsd } })
    },

    disconnectWallet: () => {
      const { wallet } = get()
      set({ wallet: { ...wallet, connected: false } })
    },

    addFunds: (amountUsd) => {
      const { wallet } = get()
      if (!wallet.connected || amountUsd <= 0) return
      set({ wallet: { ...wallet, balanceUsd: roundUsd(wallet.balanceUsd + amountUsd) } })
    },
  }
})

/*
  Stand-in for the network. A real edit is a job on a seller that takes minutes;
  here a timer fills the strip so the interface can be built and judged.
*/
const RENDER_TICK_MS = 120
const RENDER_MS_PER_SECOND_OF_VIDEO = 700
const RENDER_MIN_MS = 3000

const renders = new Map<string, ReturnType<typeof setInterval>>()

function startRender(layerId: string) {
  stopRender(layerId)
  const timer = setInterval(() => {
    const { layers } = useStudio.getState()
    const layer = layers.find((l) => l.id === layerId)
    // A real edit is finished by the network, never by this timer.
    if (!layer || layer.status !== 'rendering' || layer.live) {
      stopRender(layerId)
      return
    }
    const total = Math.max(RENDER_MIN_MS, (layer.end - layer.start) * RENDER_MS_PER_SECOND_OF_VIDEO)
    const progress = Math.min(1, layer.progress + RENDER_TICK_MS / total)
    const done = progress >= 1
    useStudio.setState({
      layers: layers.map((l) =>
        l.id === layerId ? { ...l, progress, status: done ? 'ready' : 'rendering' } : l,
      ),
    })
    if (done) stopRender(layerId)
  }, RENDER_TICK_MS)
  renders.set(layerId, timer)
}

function stopRender(layerId: string) {
  const timer = renders.get(layerId)
  if (timer !== undefined) clearInterval(timer)
  renders.delete(layerId)
}

function stopAllRenders() {
  for (const id of [...renders.keys()]) stopRender(id)
}

/** After undo or redo, a strip can come back mid-render with no timer behind it. Pick those up. */
function resumeRenders() {
  for (const layer of useStudio.getState().layers) {
    if (layer.status === 'rendering' && !layer.live && !renders.has(layer.id)) startRender(layer.id)
  }
}

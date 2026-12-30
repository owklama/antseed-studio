import { getTool, offersFor, quoteSampleEdit } from './catalog'
import { DEMO } from './demo'
import type { Clip, EditKind, EditLayer, HistoryEntry } from './types'

/*
  The project the room opens with: the Antseed trailer with a handful of edits
  already laid over it, so the first thing anyone sees is what the room does.
  Nothing here was rendered or paid for; the edits are finished placeholders.
*/

interface DemoEdit {
  kind: EditKind
  start: number
  end: number
  /** Lane above the film; 0 is nearest it. */
  track: number
  preset?: string
  prompt?: string
}

/** Laid out so the lanes stack up toward the end of the film and no two edits in a lane touch. */
const DEMO_EDITS: DemoEdit[] = [
  { kind: 'relight', start: 2, end: 6, track: 0, preset: 'golden-hour' },
  { kind: 'relight', start: 6, end: 9, track: 0, preset: 'night' },
  { kind: 'location', start: 10, end: 20, track: 0, prompt: 'Move the scene to a rainforest floor at dawn.' },
  { kind: 'angle', start: 7, end: 11, track: 1, preset: 'low' },
  { kind: 'swap-person', start: 13, end: 23, track: 1, prompt: 'Replace the lead ant with the one in the photo.' },
  { kind: 'camera', start: 15, end: 21, track: 2, preset: 'push-in' },
  { kind: 'prompt', start: 23, end: 27, track: 2, prompt: 'Add fireflies drifting over the meadow.' },
]

/**
 * Where the demo opens. The trailer fades in from black over its first half
 * second, so opening at 00:00 shows an almost black picture. Three seconds in
 * the shot is fully lit and the first Relight edit is on, so the result and the
 * original differ.
 */
export const DEMO_START_SECONDS = 3

/** The trailer as a clip. Its address is a file of the site, not an object URL, so it needs no fetching first. */
export function demoClip(): Clip {
  return {
    id: 'clip_demo',
    name: DEMO.name,
    url: DEMO.url,
    duration: DEMO.duration,
    width: DEMO.width,
    height: DEMO.height,
    thumbnails: [...DEMO.thumbnails],
  }
}

/** The demo's edits, priced from the catalog like any other, finished and switched on. */
export function demoLayers(): EditLayer[] {
  return DEMO_EDITS.map((edit, index) => {
    const tool = getTool(edit.kind)
    const seconds = edit.end - edit.start
    // The tool's first model that takes this length, at its first resolution.
    const offer = offersFor(edit.kind).find((o) => quoteSampleEdit(o, seconds, o.tiers[0].resolution).ok)
    if (!offer) throw new Error(`No model for the demo's ${edit.kind} edit of ${seconds} seconds`)
    const resolution = offer.tiers[0].resolution
    const quoted = quoteSampleEdit(offer, seconds, resolution)
    const preset = tool.presets.find((p) => p.id === edit.preset)
    return {
      id: `edit_demo_${index + 1}`,
      kind: edit.kind,
      start: edit.start,
      end: edit.end,
      fullStart: edit.start,
      fullEnd: edit.end,
      track: edit.track,
      prompt: edit.prompt ?? preset?.prompt ?? '',
      preset: preset?.id ?? null,
      references: [],
      settings: [],
      mask: [],
      modelId: offer.id,
      modelName: offer.name,
      sellerName: offer.sellerName,
      resolution,
      priceUsd: quoted.ok ? quoted.quote.totalUsd : 0,
      status: 'ready',
      progress: 1,
      enabled: true,
      createdAt: index,
    }
  })
}

/** True for an edit that came with the demo project: it was never rendered or paid for. */
export function isDemoEdit(layer: Pick<EditLayer, 'id'>): boolean {
  return layer.id.startsWith('edit_demo_')
}

/** One undo step per demo edit, as if each had been added in turn. */
export function demoHistory(layers: readonly EditLayer[]): HistoryEntry[] {
  return layers.map((layer, index) => ({
    id: `step_demo_${index + 1}`,
    label: getTool(layer.kind).label,
    at: 0,
    before: { cuts: [], layers: layers.slice(0, index).map((l) => ({ ...l })) },
  }))
}

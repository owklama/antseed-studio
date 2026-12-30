import { getTool } from '../../studio/catalog'
import { KIND_LOOK } from '../../studio/kinds'
import { layersAt } from '../../studio/timeline'
import { isLiveEdit, type EditKind, type EditLayer, type LivePhase } from '../../studio/types'
import { layerStatusText } from '../../live/selectors'
import { hasResult } from './results'

/*
  What the picture shows at a moment, as strings. The viewer selects these from
  the store while the playhead moves sixty times a second; a string only
  changes when the answer does, so the picture re-renders at strip edges and
  not on every frame.

  Two kinds of edit are told apart throughout. A sample edit is a stand-in
  look (a CSS filter) that nobody made or paid for. A real edit is a video: it
  never gets a stand-in look, because a made-up result for a paid edit would
  be a lie. Its video is chosen in results.ts.
*/

/** The finished sample edits shown at a moment, lowest row first. */
function samplesAt(layers: readonly EditLayer[], time: number): EditLayer[] {
  return layersAt(layers, time).filter((layer) => !isLiveEdit(layer))
}

/** The CSS filter standing in for the sample edits at a moment, lowest row first. Empty when there are none. */
export function lookFilterAt(layers: readonly EditLayer[], time: number): string {
  return samplesAt(layers, time)
    .map((layer) => KIND_LOOK[layer.kind].placeholderFilter)
    .join(' ')
}

/** True when the picture at a moment wears a sample edit's stand-in look. */
export function sampleLookAt(layers: readonly EditLayer[], time: number): boolean {
  return samplesAt(layers, time).length > 0
}

/**
 * The kinds of the edits shown at a moment, comma-separated, lowest row
 * first: sample edits, and real ones whose video is here. Read back with
 * `parseKinds`.
 */
export function activeKindsAt(layers: readonly EditLayer[], time: number): string {
  return layersAt(layers, time)
    .filter((layer) => !isLiveEdit(layer) || hasResult(layer))
    .map((layer) => layer.kind)
    .join(',')
}

export function parseKinds(kinds: string): EditKind[] {
  return kinds.split(',').filter((kind): kind is EditKind => kind in KIND_LOOK)
}

/** The phases in which something is happening right now. In the others the edit waits on the user. */
const BUSY_PHASES: readonly LivePhase[] = ['preparing', 'uploading', 'queued', 'processing', 'downloading']

/** One edit being made over a moment: its tool, where it stands, and whether work is going on. */
export interface WorkingLine {
  tool: string
  /** "Making the video", "Paused", "Rendering 42%": the words of `layerStatusText`. */
  status: string
  /** False while the edit waits on the user (paused, a changed price, no answer). */
  busy: boolean
}

/**
 * The visible edits still being made over a moment, lowest row first. For a
 * real edit the status names its phase; it has no true percentage. A failed
 * edit is not being made and gets no line.
 */
export function workingAt(layers: readonly EditLayer[], time: number): WorkingLine[] {
  return layers
    .filter((l) => l.enabled && l.status === 'rendering' && time >= l.start && time < l.end)
    .sort((a, b) => a.track - b.track)
    .map((l) => ({
      tool: getTool(l.kind).label,
      status: layerStatusText(l),
      busy: !isLiveEdit(l) || BUSY_PHASES.includes(l.live.phase),
    }))
}

/** `workingAt` as one string, a line per edit, for selecting from the store. Read back with `parseWorking`. */
export function workingLinesAt(layers: readonly EditLayer[], time: number): string {
  return workingAt(layers, time)
    .map((line) => `${line.busy ? 'busy' : 'waiting'}\t${line.tool}\t${line.status}`)
    .join('\n')
}

export function parseWorking(lines: string): WorkingLine[] {
  return lines
    .split('\n')
    .map((line) => line.split('\t'))
    .filter((parts) => parts.length === 3)
    .map(([state, tool, status]) => ({ tool, status, busy: state === 'busy' }))
}

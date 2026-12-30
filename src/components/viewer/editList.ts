import { layerStatusText } from '../../live/selectors'
import { getTool } from '../../studio/catalog'
import { isLiveEdit, type EditLayer, type LiveFailure } from '../../studio/types'
import { hasResult } from './results'

/*
  The words and sums behind the "Applied edits" popover, kept apart from the
  components so they can be tested without rendering anything.
*/

/** What the toolbar button says: "No edits yet", "1 edit", "7 edits". */
export function editCountLabel(count: number): string {
  if (count === 0) return 'No edits yet'
  return count === 1 ? '1 edit' : `${count} edits`
}

export interface NumberedEdit {
  layer: EditLayer
  /** The edit's place in the order the edits were made: the oldest is 1. */
  number: number
}

/**
 * The edits as the popover lists them: newest first, each with its running
 * number. The number comes from when the edit was made, not from where it
 * sits on the timeline, so it stays the same when other edits are trimmed or
 * moved. Edits made in the same instant keep the order the project has them in.
 */
export function numberedNewestFirst(layers: readonly EditLayer[]): NumberedEdit[] {
  return layers
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => a.layer.createdAt - b.layer.createdAt || a.index - b.index)
    .map(({ layer }, place) => ({ layer, number: place + 1 }))
    .reverse()
}

/** "Relight 2": the tool's name and the edit's running number. */
export function editName(edit: NumberedEdit): string {
  return `${getTool(edit.layer.kind).label} ${edit.number}`
}

/**
 * What to say beside an edit's seconds when it is not simply done and showing:
 * the words of `layerStatusText`, or nothing for "Ready". A real edit names
 * its phase; it has no true percentage.
 */
export function editNote(layer: Pick<EditLayer, 'status' | 'progress' | 'enabled' | 'live'>): string | null {
  const text = layerStatusText(layer)
  return text === 'Ready' ? null : text
}

/**
 * Only a real edit whose video has arrived is a file. Hidden edits are
 * finished too. A sample edit is a stand-in look: there is nothing to save.
 */
export function canDownload(layer: EditLayer): boolean {
  return hasResult(layer)
}

/**
 * Why the download button has nothing to do, in one line, or null when at
 * least one edit can be downloaded.
 */
export function downloadHint(layers: readonly EditLayer[]): string | null {
  if (layers.some(canDownload)) return null
  if (layers.every((layer) => !isLiveEdit(layer))) {
    return 'Sample edits are placeholder looks, so there is no video to download.'
  }
  return 'No edit is ready to download yet. An edit can be downloaded once its video has arrived.'
}

/** The edits a press on the footer button saves: the ticked ones, or all that can be saved when none or all are ticked. */
export function chosenForDownload(layers: readonly EditLayer[], ticked: readonly string[]): EditLayer[] {
  const chosen = tickedAmong(layers, ticked)
  return layers.filter((layer) => canDownload(layer) && (chosen.length === 0 || chosen.includes(layer.id)))
}

/** Whether a failed edit was charged, as a sentence to follow the seller's reason. */
export function chargeText(charged: LiveFailure['charged']): string {
  if (charged === 'no') return 'Nothing was charged.'
  if (charged === 'yes') return 'It was charged.'
  return 'It is not known whether it was charged. Check your deposit.'
}

/** What a failed, paused or unanswered real edit has to say for itself, or null. */
export function failureText(layer: Pick<EditLayer, 'live'>): string | null {
  const failure = layer.live?.failure
  if (!failure) return null
  return `${failure.reason.replace(/[.\s]+$/, '')}. ${chargeText(failure.charged)}`
}

/**
 * The word before a real edit's price. Only a delivered edit has been paid
 * for; until then the figure is what it will cost.
 */
export function priceWord(layer: Pick<EditLayer, 'live'>): 'Paid' | 'Price' {
  return layer.live?.phase === 'delivered' ? 'Paid' : 'Price'
}

/** How many of the edits that can be ticked are: what the header's box shows. */
export type PickState = 'none' | 'some' | 'all'

/** `ticked` may name edits that are gone or can no longer be downloaded; those do not count. */
export function tickedAmong(layers: readonly EditLayer[], ticked: readonly string[]): string[] {
  return layers.filter((layer) => canDownload(layer) && ticked.includes(layer.id)).map((layer) => layer.id)
}

export function pickState(layers: readonly EditLayer[], ticked: readonly string[]): PickState {
  const available = layers.filter(canDownload).length
  const chosen = tickedAmong(layers, ticked).length
  if (chosen === 0) return 'none'
  return chosen === available ? 'all' : 'some'
}

/**
 * The footer button. With nothing ticked it downloads everything, and with
 * everything ticked it does the same, so both say "Download all".
 */
export function downloadLabel(layers: readonly EditLayer[], ticked: readonly string[]): string {
  const chosen = tickedAmong(layers, ticked).length
  if (pickState(layers, ticked) !== 'some') return 'Download all'
  return chosen === 1 ? 'Download 1 edit' : `Download ${chosen} edits`
}

/**
 * The film-strip frame that shows a moment of the clip. The strip's frames
 * are taken from equal slices of the clip, so a moment falls in exactly one.
 * Null while the frames are still being made.
 */
export function frameAt(thumbnails: readonly string[] | undefined, time: number, duration: number): string | null {
  if (!thumbnails || thumbnails.length === 0) return null
  const share = duration > 0 ? time / duration : 0
  const index = Math.floor(share * thumbnails.length)
  return thumbnails[Math.min(thumbnails.length - 1, Math.max(0, index))]
}

/** The popover hangs this far under its button. */
export const POPOVER_GAP = 8
/** And stops this far above the foot of the stage. */
const POPOVER_MARGIN = 12
/** Header, one edit and footer: below this it is better to run past the stage than to show nothing. */
const POPOVER_MIN_HEIGHT = 264

/**
 * How tall the popover may be, in pixels: from under its button down to the
 * foot of the stage, which clips whatever runs past its rounded edge.
 */
export function popoverRoom(buttonBottom: number, stageBottom: number): number {
  return Math.max(POPOVER_MIN_HEIGHT, Math.floor(stageBottom - buttonBottom - POPOVER_GAP - POPOVER_MARGIN))
}

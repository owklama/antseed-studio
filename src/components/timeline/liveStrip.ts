import { layerStatusText } from '../../live'
import { isLiveEdit, type EditLayer } from '../../studio/types'

/*
  How a strip presents a real, paid edit. A sample edit keeps the look it
  always had; a real one is drawn by where its job stands. Pure, so every
  phase can be tested without a store.
*/

/**
 * - `sample`: not a real edit.
 * - `working`: the job is moving (preparing, sending, queued, being made, downloading).
 * - `waiting`: the job has stopped and needs the user: paused, a higher price to answer, or no answer.
 * - `failed`: there is no video and there will not be one.
 * - `delivered`: the video is here.
 */
export type StripState = 'sample' | 'working' | 'waiting' | 'failed' | 'delivered'

export function stripState(layer: Pick<EditLayer, 'live'>): StripState {
  if (!isLiveEdit(layer)) return 'sample'
  switch (layer.live.phase) {
    case 'delivered':
      return 'delivered'
    case 'failed':
      return 'failed'
    case 'kept':
    case 'price-check':
    case 'no-answer':
      return 'waiting'
    default:
      return 'working'
  }
}

type Facts = Pick<EditLayer, 'status' | 'progress' | 'enabled' | 'live'>

/**
 * Where a real edit stands, in words, for the strip's label: the phase, with
 * how much has arrived while downloading (the shared wording adds it). Never a
 * percentage: a real edit has none.
 */
export function liveStatusText(layer: Facts): string {
  // The size while downloading is part of the shared wording now, so nothing is added here.
  return layerStatusText(layer)
}

/**
 * What is said about a real edit beside its name, for a screen reader and the
 * tooltip. A failure adds the reason given for it. Undefined when there is
 * nothing to add: delivered and showing.
 */
export function liveDescription(layer: Facts): string | undefined {
  const state = stripState(layer)
  if (state === 'sample') return undefined
  if (state === 'delivered') return layer.enabled ? undefined : 'Hidden, left out of the result'
  const text = liveStatusText(layer)
  const reason = layer.live?.failure?.reason
  return state !== 'working' && reason ? `${text}. ${reason}` : text
}

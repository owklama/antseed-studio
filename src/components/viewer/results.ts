import { clamp } from '../../studio/timeline'
import { isLiveEdit, type EditLayer, type LiveEdit } from '../../studio/types'
import { topmostFirst } from '../../live/stack'

/*
  Which real edit's video the picture shows at a moment, where in that video,
  and how its player is kept in step with the main one. All of it pure, so the
  choices can be tested without a video element; `useResultSync` carries them
  out.
*/

/** A real edit whose finished video is in this browser, ready to be played. */
export type DeliveredLayer = EditLayer & { live: LiveEdit & { resultUrl: string } }

export function hasResult(layer: EditLayer): layer is DeliveredLayer {
  return isLiveEdit(layer) && layer.live.phase === 'delivered' && layer.live.resultUrl !== null
}

/** The seconds an edit is shown for: its trimmed range, end not included. */
function covers(layer: Pick<EditLayer, 'start' | 'end'>, time: number): boolean {
  return time >= layer.start && time < layer.end
}

/** A result that may be shown at all: delivered, and not switched off. */
function shows(layer: EditLayer): layer is DeliveredLayer {
  return layer.enabled && hasResult(layer)
}

/**
 * The real edit whose video is the picture at a moment, or null when the
 * picture there is the original (with or without a sample look). Hidden edits
 * never show; where several overlap, the topmost one does.
 */
export function resultLayerAt(layers: readonly EditLayer[], time: number): DeliveredLayer | null {
  // Reversed first: of two edits made in the same instant on one row, the later one in the project wins.
  const [top] = [...layers].reverse().filter(shows).filter((layer) => covers(layer, time)).sort(topmostFirst)
  return top ?? null
}

/**
 * Where in an edit's video a moment of the clip is. The video starts at the
 * first second that was paid for, not at the trimmed start, so trimming does
 * not shift it.
 */
export function resultTime(layer: Pick<EditLayer, 'fullStart' | 'fullEnd'>, playhead: number): number {
  return clamp(playhead - layer.fullStart, 0, layer.fullEnd - layer.fullStart)
}

/** A result's player is made this long before the playhead reaches it, so its first frame is ready. */
export const PRELOAD_LEAD_SECONDS = 3
/** And kept this long after the playhead has left, in case it steps straight back. */
export const LINGER_SECONDS = 1
/** The most result players alive at once. Each one is a decoder. */
export const MAX_RESULT_VIDEOS = 3

/**
 * The results worth having a player for at a moment: those the playhead is in
 * or about to reach, never every result in the project. The ones under the
 * playhead come first, topmost first, so the cap never drops what is on show.
 */
export function resultsNear(layers: readonly EditLayer[], time: number): DeliveredLayer[] {
  const near = [...layers]
    .reverse()
    .filter(shows)
    .filter((layer) => time >= layer.start - PRELOAD_LEAD_SECONDS && time < layer.end + LINGER_SECONDS)
  const under = near.filter((layer) => covers(layer, time)).sort(topmostFirst)
  const around = near
    .filter((layer) => !covers(layer, time))
    // Nearest edge first: the one the playhead will reach soonest.
    .sort((a, b) => edgeDistance(a, time) - edgeDistance(b, time))
  return [...under, ...around].slice(0, MAX_RESULT_VIDEOS)
}

function edgeDistance(layer: Pick<EditLayer, 'start' | 'end'>, time: number): number {
  return time < layer.start ? layer.start - time : time - layer.end
}

/**
 * `resultsNear` as a string of "id, address" lines, in a fixed order. The
 * picture selects this while the playhead moves; it only changes when a
 * player has to be made or dropped.
 */
export function nearKey(layers: readonly EditLayer[], time: number): string {
  return resultsNear(layers, time)
    .map((layer) => `${layer.id}\t${layer.live.resultUrl}`)
    .sort()
    .join('\n')
}

export function parseNear(key: string): { id: string; url: string }[] {
  return key
    .split('\n')
    .filter((line) => line.includes('\t'))
    .map((line) => {
      const at = line.indexOf('\t')
      return { id: line.slice(0, at), url: line.slice(at + 1) }
    })
}

/** While playing, a result this far from the main video is pulled back into step. */
export const PLAY_DRIFT_SECONDS = 0.08
/** And is in step again once it is this close. */
export const SETTLED_SECONDS = 0.02
/** Past this it is not drift but a jump (the user moved the playhead): seek, do not chase. */
export const SEEK_NOT_CHASE_SECONDS = 0.5
/** While paused the result should match the playhead closely, for scrubbing. */
export const SCRUB_DRIFT_SECONDS = 0.03
/** A frame before a result's last moment: where it waits once the playhead has passed it. */
const LAST_FRAME_SECONDS = 0.04

/** How much faster or slower a result plays while it closes a small gap. Silent, so it cannot be heard. */
export const CATCH_UP_RATE = 1.1
export const FALL_BACK_RATE = 0.9

export interface MainClock {
  playing: boolean
  /** The main video's moment, in seconds of the clip. */
  playhead: number
}

/** What a result's player is doing now. */
export interface ResultPlayer {
  paused: boolean
  /** It has run to its own end. Playing it again would start it over from its first frame. */
  ended: boolean
  seeking: boolean
  /** Its own time, in seconds from its start. */
  time: number
  /** Its speed against the main video: 1 when in step. */
  rate: number
  /** The moment it was last sent to while paused, or null. Some browsers land a frame off; asking again would seek forever. */
  asked: number | null
}

/** What to do to a result's player so it shows the main video's moment. */
export interface ResultStep {
  /** True while the result plays along. False while it waits, paused, on one frame. */
  running: boolean
  /** Send the player here, or null to leave its time alone. */
  seekTo: number | null
  rate: number
  play: boolean
  pause: boolean
}

/**
 * One step of keeping a result in step with the main video.
 *
 * Playing inside the edit's seconds, the result plays too. A small gap (past
 * PLAY_DRIFT_SECONDS) is closed by playing slightly fast or slow until it is
 * gone, because seeking a playing video costs more time than the gap; only a
 * jump is a seek. Paused, or outside its seconds, the result is paused on the
 * frame for the playhead, or on the frame it will come in on.
 */
export function resultStep(
  layer: Pick<EditLayer, 'start' | 'end' | 'fullStart' | 'fullEnd'>,
  clock: MainClock,
  player: ResultPlayer,
): ResultStep {
  const inside = covers(layer, clock.playhead)
  const running = clock.playing && inside

  if (running) {
    const target = resultTime(layer, clock.playhead)
    // A video a frame shorter than its seconds ends just before the playhead leaves; it then rests on its last frame.
    const play = player.paused && !player.ended
    // Above zero: the result is behind.
    const gap = target - player.time
    const size = Math.abs(gap)
    if (size > SEEK_NOT_CHASE_SECONDS) {
      // A seek under way is left to land; asking again each frame would never show a picture.
      return { running, seekTo: player.seeking ? null : target, rate: 1, play, pause: false }
    }
    const chasing = player.rate !== 1
    const offStep = size > (chasing ? SETTLED_SECONDS : PLAY_DRIFT_SECONDS)
    const rate = offStep ? (gap > 0 ? CATCH_UP_RATE : FALL_BACK_RATE) : 1
    return { running, seekTo: null, rate, play, pause: false }
  }

  const target = waitingTime(layer, clock.playhead)
  const off = Math.abs(player.time - target) > SCRUB_DRIFT_SECONDS
  const seekTo = !player.seeking && off && target !== player.asked ? target : null
  return { running, seekTo, rate: 1, play: false, pause: !player.paused }
}

/** The frame a paused result rests on: the playhead's, or the one nearest it when the playhead is outside the edit. */
function waitingTime(layer: Pick<EditLayer, 'start' | 'end' | 'fullStart' | 'fullEnd'>, playhead: number): number {
  if (playhead < layer.start) return resultTime(layer, layer.start)
  if (playhead >= layer.end) return Math.max(resultTime(layer, layer.start), resultTime(layer, layer.end) - LAST_FRAME_SECONDS)
  return resultTime(layer, playhead)
}

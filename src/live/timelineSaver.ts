/**
 * Keeps each real strip's place on the timeline in step with its stored
 * record, and remembers which strips the user has taken off. It writes only
 * what changed since it last looked, because the editor's state changes on
 * every frame of playback.
 */
import type { EditLayer } from '../studio/types'
import type { ResultStore } from './results.ts'

/** A strip that was on the timeline of the open video and has been removed from it. */
const OFF = 'off'

export interface TimelineSaver {
  /** Look at the open video's strips and store whatever moved, was switched, or was removed. */
  save(clipId: string | null, layers: readonly EditLayer[]): void
  /** Whether the strip was removed from the open video's timeline, or null when it was never seen on it. */
  removed(layerId: string): boolean | null
}

export function createTimelineSaver(deps: () => { results: ResultStore; now(): number }): TimelineSaver {
  /** What was last saved of each real layer's place on the timeline. */
  const saved = new Map<string, string>()
  let savedClipId: string | null = null

  return {
    save(clipId, layers) {
      if (clipId !== savedClipId) {
        // Another video (or none): its strips going away is not the user removing them.
        saved.clear()
        savedClipId = clipId
      }
      const { results, now } = deps()
      const seen = new Set<string>()
      for (const layer of layers) {
        if (!layer.live) continue
        seen.add(layer.id)
        const signature = `${layer.start}|${layer.end}|${layer.track}|${layer.enabled}`
        if (saved.get(layer.id) === signature) continue
        saved.set(layer.id, signature)
        void results
          .patch(layer.id, (record) => ({ ...record, onTimeline: true, layer: { ...record.layer, start: layer.start, end: layer.end, track: layer.track, enabled: layer.enabled }, savedAt: now() }))
          .catch(() => {})
      }
      for (const id of [...saved.keys()]) {
        if (seen.has(id) || saved.get(id) === OFF) continue
        saved.set(id, OFF)
        void results.patch(id, (record) => ({ ...record, onTimeline: false, savedAt: now() })).catch(() => {})
      }
    },
    removed(layerId) {
      if (savedClipId === null || !saved.has(layerId)) return null
      return saved.get(layerId) === OFF
    },
  }
}

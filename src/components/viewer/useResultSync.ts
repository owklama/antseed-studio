import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { useStudio } from '../../studio/store'
import { hasResult, resultLayerAt, resultStep } from './results'

/** `HTMLMediaElement.HAVE_CURRENT_DATA`: the player has a frame to show. */
const HAS_FRAME = 2

/**
 * Keeps the players of real edits' videos in step with the main video, which
 * the store drives. Like the main sync, it listens to the store outside
 * React: the playhead moves every frame and must not re-render the picture.
 *
 * It also decides which result is seen, by opacity and not by rendering, so
 * the switch at an edit's first frame is a style change on a player that
 * already holds that frame. A player with no frame yet stays clear, and the
 * original shows through until it has one.
 *
 * `boxRef` holds the players, each marked `data-result` with its edit's id.
 * `near` is the list of them; a new list is a reason to look again.
 */
export function useResultSync(boxRef: RefObject<HTMLDivElement | null>, near: string) {
  const asked = useRef(new Map<string, number>())

  const sync = useCallback(() => {
    const box = boxRef.current
    if (!box) return
    const { layers, playhead, playing } = useStudio.getState()
    const shown = resultLayerAt(layers, playhead)
    const alive = new Set<string>()

    for (const video of box.querySelectorAll<HTMLVideoElement>('video[data-result]')) {
      const id = video.dataset.result ?? ''
      alive.add(id)
      const layer = layers.find((candidate) => candidate.id === id)
      if (!layer || !layer.enabled || !hasResult(layer)) {
        // On its way out: the list this player came from is a render behind the project.
        if (!video.paused) video.pause()
        video.style.opacity = '0'
        continue
      }

      const step = resultStep(
        layer,
        { playing, playhead },
        {
          paused: video.paused,
          ended: video.ended,
          seeking: video.seeking,
          time: video.currentTime,
          rate: video.playbackRate,
          asked: asked.current.get(id) ?? null,
        },
      )
      // Time moves by itself while it runs, so the moment last asked for is no longer where it rests.
      if (step.running) asked.current.delete(id)
      if (step.seekTo !== null) {
        if (!step.running) asked.current.set(id, step.seekTo)
        video.currentTime = step.seekTo
      }
      if (video.playbackRate !== step.rate) video.playbackRate = step.rate
      if (step.pause) video.pause()
      // Silent, so it is always allowed to play; a rejection is only a pause that overtook it.
      if (step.play) video.play().catch(() => {})
      video.style.opacity = shown?.id === id && video.readyState >= HAS_FRAME ? '1' : '0'
    }

    for (const id of asked.current.keys()) if (!alive.has(id)) asked.current.delete(id)
  }, [boxRef])

  useEffect(() => {
    sync()
    return useStudio.subscribe((state, previous) => {
      if (state.playhead !== previous.playhead || state.playing !== previous.playing || state.layers !== previous.layers) {
        sync()
      }
    })
  }, [sync, near])

  return sync
}

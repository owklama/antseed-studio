import { useEffect, type DragEvent } from 'react'
import { useStudio } from '../../studio/store'
import { EmptyState } from './EmptyState'
import { OpeningFrame } from './OpeningFrame'
import { Picture } from './Picture'
import { ShortcutsPage } from './ShortcutsPage'
import { Toolbar } from './Toolbar'
import { useOpenVideo } from './useOpenVideo'
import { Walkthrough } from './Walkthrough'

/** A dropped file the browser is not told to refuse replaces the whole page with that file. */
function refuseDrop(event: DragEvent) {
  event.preventDefault()
  event.dataTransfer.dropEffect = 'none'
}

/**
 * The stage above the timeline: its toolbar, then one of five things. A video
 * being read in comes first, because it is what the user just asked for; then
 * the walkthrough or the shortcuts page; then the picture, or the invitation
 * to open one.
 *
 * A video can be dropped anywhere here while the stage is empty or holds the
 * demo. Once the user's own video is open a drop is refused, because it would
 * replace paid-for work.
 */
export function Viewer() {
  const clipId = useStudio((s) => s.clip?.id ?? null)
  const isDemo = useStudio((s) => s.isDemo)
  const opening = useStudio((s) => s.opening !== null)
  const stageView = useStudio((s) => s.stageView)
  const video = useOpenVideo()
  const takesDrop = clipId === null || isDemo
  const dropHandlers = takesDrop ? video.dropHandlers : { onDragOver: refuseDrop, onDrop: refuseDrop }

  // A failed open is reported beside the video it failed to replace. Once a different video is on the
  // stage (opened here or from the tool column), that report is stale.
  const { clearError } = video
  useEffect(() => clearError(), [clipId, clearError])

  // The picture leaves the stage while another video is read in, and nothing should play unseen.
  useEffect(() => {
    if (opening) useStudio.getState().setPlaying(false)
  }, [opening])

  return (
    <section aria-label="Viewer" className="flex min-h-0 min-w-0 flex-col" {...dropHandlers}>
      <Toolbar />
      <div className="relative flex min-h-0 flex-1 flex-col">
        {opening ? (
          <OpeningFrame />
        ) : stageView === 'how-it-works' ? (
          <Walkthrough />
        ) : stageView === 'shortcuts' ? (
          <ShortcutsPage />
        ) : clipId ? (
          // Keyed by clip, so a new video starts with a fresh player and no leftover playback state.
          <Picture key={clipId} onUpload={video.open} openError={video.error} />
        ) : (
          <EmptyState dragging={video.dragging} error={video.error} onChoose={video.open} />
        )}
        {takesDrop && video.dragging ? (
          <div
            className="pointer-events-none absolute inset-3 rounded-panel border-2 border-dashed border-seed"
            aria-hidden="true"
          />
        ) : null}
      </div>
    </section>
  )
}

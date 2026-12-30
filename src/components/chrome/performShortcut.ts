import { useLive } from '../../live'
import { useStudio } from '../../studio/store'
import { BRUSH_STEP, JUMP_SECONDS, STEP_SECONDS, type ShortcutAction } from './shortcuts'

/** Do the action. Returns false when there was nothing for it to do, so the key keeps its normal meaning. */
export function performShortcut(action: ShortcutAction): boolean {
  const state = useStudio.getState()
  if (state.stageView !== 'edit') {
    // The walkthrough and the shortcuts page cover the editor, so its keys would act on things out of sight.
    // Escape leaves them.
    if (action !== 'dismiss') return false
    state.setStageView('edit')
    return true
  }
  // The prompt tool is the one that paints a mask on the picture.
  // Live edits take no painted area yet, so the brush and its keys are off while the studio is live.
  const painting = state.activeTool === 'prompt' && useLive.getState().mode !== 'live'
  switch (action) {
    case 'toggle-play':
      // The picture is off screen while a new video is read in.
      if (state.opening) return false
      state.togglePlay()
      return true
    case 'step-back':
      state.setPlayhead(state.playhead - STEP_SECONDS)
      return true
    case 'step-forward':
      state.setPlayhead(state.playhead + STEP_SECONDS)
      return true
    case 'jump-back':
      state.setPlayhead(state.playhead - JUMP_SECONDS)
      return true
    case 'jump-forward':
      state.setPlayhead(state.playhead + JUMP_SECONDS)
      return true
    case 'go-to-start':
      state.setPlayhead(0)
      return true
    case 'go-to-end':
      if (state.clip) state.setPlayhead(state.clip.duration)
      return true
    case 'cut':
      state.cutAtPlayhead()
      return true
    case 'undo':
      // While a mask is being painted, undo takes back strokes before it reaches the project.
      if (painting && state.mask.length > 0) state.undoMaskStroke()
      else state.undo()
      return true
    case 'redo':
      state.redo()
      return true
    case 'remove-layer':
      if (!state.selectedLayerId) return false
      state.removeLayer(state.selectedLayerId)
      return true
    case 'dismiss':
      if (state.activeTool) state.closeTool()
      else if (state.selectedLayerId) state.selectLayer(null)
      else if (state.range) state.setRange(null)
      else return false
      return true
    case 'brush-paint':
      if (!painting) return false
      state.setBrush({ mode: 'paint' })
      return true
    case 'brush-erase':
      if (!painting) return false
      state.setBrush({ mode: 'erase' })
      return true
    case 'brush-smaller':
      if (!painting) return false
      state.setBrush({ size: stepped(state.brush.size, -BRUSH_STEP) })
      return true
    case 'brush-larger':
      if (!painting) return false
      state.setBrush({ size: stepped(state.brush.size, BRUSH_STEP) })
      return true
  }
}

/** Avoids float noise such as 0.09999999999999999 building up over repeated steps. */
function stepped(size: number, change: number): number {
  return Math.round((size + change) * 1000) / 1000
}

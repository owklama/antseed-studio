import { useMemo } from 'react'
import { useStudio } from '../../studio/store'
import { focusColumn, type FocusColumn } from './focus'
import { useTimelineHover } from './hover'

/** The focused seconds, from the hover here and the selection in the studio store. Never reads the playhead. */
export function useFocusColumn(): FocusColumn | null {
  const hover = useTimelineHover((s) => s.target)
  const trim = useTimelineHover((s) => s.trim)
  const layers = useStudio((s) => s.layers)
  const selectedLayerId = useStudio((s) => s.selectedLayerId)
  const range = useStudio((s) => s.range)
  const composing = useStudio((s) => s.activeTool !== null)
  return useMemo(
    () => focusColumn({ hover, trim, layers, selectedLayerId, range, composing }),
    [hover, trim, layers, selectedLayerId, range, composing],
  )
}

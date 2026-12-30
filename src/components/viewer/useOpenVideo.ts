import { useCallback, useRef, useState } from 'react'
import { openClipFile } from '../../studio/openClip'
import { useFileDrop } from '../../ui/useFileDrop'

/**
 * Opening a video by file picker or by drop. The store carries the progress of
 * the read-in; this keeps what the stage shows around it: whether a file is
 * being dragged over, and the reason the last file did not open.
 */
export function useOpenVideo() {
  const [error, setError] = useState<string | null>(null)
  // Counts the files handed over, so one that was overtaken says nothing when it finally steps aside.
  const latest = useRef(0)

  async function open(file: File | undefined) {
    if (!file) return
    latest.current += 1
    const mine = latest.current
    setError(null)
    const outcome = await openClipFile(file)
    // Only the last file's outcome stands: an earlier one finishing late must not wipe why the last did not open.
    if (mine === latest.current) setError(outcome)
  }

  /** Forget the last failure, once what is on the stage has changed and it no longer explains anything. */
  const clearError = useCallback(() => setError(null), [])

  const { dragging, handlers: dropHandlers } = useFileDrop((files) => void open(files[0]))

  return { dragging, error, clearError, open, dropHandlers }
}

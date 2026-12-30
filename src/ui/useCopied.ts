import { useCallback, useEffect, useState } from 'react'

/** How long "Copied" is shown before the control goes back to offering the copy. */
const SHOWN_MS = 1600

/**
 * Copy text to the clipboard and say so for a moment: `copied` is true from a
 * copy that worked until a moment later. A page that may not write to the
 * clipboard copies nothing and `copied` stays false, so whatever was to be
 * copied should stay selectable.
 */
export function useCopied(): [copied: boolean, copy: (text: string) => void] {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = useCallback((text: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => {},
    )
  }, [])

  return [copied, copy]
}

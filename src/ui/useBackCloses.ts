import { useEffect, useRef } from 'react'

let opened = 0

/**
 * Makes the browser's Back button close something that is open over a page (a
 * large preview, a file's detail) and stay on the page, where it used to leave
 * the page with the thing still in mind. Opening adds one step to the history;
 * Back takes it and closes; closing any other way takes the step back out.
 */
export function useBackCloses(open: boolean, close: () => void): void {
  const closeNow = useRef(close)
  useEffect(() => {
    closeNow.current = close
  })

  useEffect(() => {
    if (!open) return
    opened += 1
    const mark = `overlay-${opened}`
    const state: unknown = window.history.state
    window.history.pushState({ ...(typeof state === 'object' && state !== null ? state : {}), overlay: mark }, '')
    let wentBack = false
    const onBack = () => {
      wentBack = true
      closeNow.current()
    }
    window.addEventListener('popstate', onBack)
    return () => {
      window.removeEventListener('popstate', onBack)
      if (wentBack) return
      // After the page has settled: when closing moved to another page, or something opened right after, the step is no longer on top and is left alone.
      setTimeout(() => {
        const top = window.history.state as { overlay?: string } | null
        if (top?.overlay === mark) window.history.back()
      })
    }
  }, [open])
}

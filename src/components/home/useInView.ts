import { useEffect, useState, type RefObject } from 'react'

/** How much of a picture must be on screen before its clip plays. */
const IN_VIEW_SHARE = 0.35

const canObserve = () => typeof IntersectionObserver !== 'undefined'

/**
 * True while enough of the element is on screen; false until the browser has
 * looked. Where the browser cannot look at all, the answer is always true:
 * playing is the better guess for a picture at the top of the page.
 */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || !canObserve()) return
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? false), {
      threshold: IN_VIEW_SHARE,
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return inView || !canObserve()
}

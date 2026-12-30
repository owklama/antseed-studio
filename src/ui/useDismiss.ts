import { useEffect, useRef, type RefObject } from 'react'

export interface DismissOptions {
  /** Nothing is listened for while this is false. */
  open: boolean
  /** A press inside any of these is the overlay's own business and dismisses nothing. */
  inside: readonly RefObject<Element | null>[]
  /** A press anywhere else. Focus is left to go where the press sends it. */
  onOutsidePress?: () => void
  /**
   * Escape, from anywhere on the page. The key is marked as handled first, so
   * a page's own Escape shortcut does not also act on it. Leave this out when
   * the overlay reads Escape from its own key handler.
   */
  onEscape?: () => void
  /** The window changed size: an overlay placed from a measurement is in the wrong place now. */
  onResize?: () => void
  /** Something that contains this element scrolled, which moves it out from under the overlay. */
  onScrollOf?: { anchor: RefObject<Element | null>; close: () => void }
}

/**
 * The ways an overlay (a menu, a popover, a picker) is put away without a
 * choice being made. Every listener is on the document in the capture phase:
 * ahead of the page's own shortcuts, and of anything that stops an event
 * travelling. The callbacks may change between renders without the listeners
 * being torn down.
 */
export function useDismiss(options: DismissOptions): void {
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })

  const { open } = options
  useEffect(() => {
    if (!open) return

    function onPointerDown(event: PointerEvent) {
      const { inside, onOutsidePress } = latest.current
      const target = event.target
      if (!onOutsidePress || !(target instanceof Node)) return
      if (inside.some((ref) => ref.current?.contains(target))) return
      onOutsidePress()
    }
    function onKeyDown(event: KeyboardEvent) {
      const { onEscape } = latest.current
      if (!onEscape || event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      onEscape()
    }
    function onResize() {
      latest.current.onResize?.()
    }
    function onScroll(event: Event) {
      const watched = latest.current.onScrollOf
      if (watched && event.target instanceof Node && event.target.contains(watched.anchor.current)) watched.close()
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])
}

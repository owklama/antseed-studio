import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

interface PickerBesideProps {
  /** The panel the picker was opened from. The picker sits against its right edge. */
  anchor: RefObject<HTMLElement | null>
  onClose: () => void
  children: ReactNode
}

const GAP = 8
const EDGE = 16

/**
 * Holds the file picker beside the panel it was opened from, so it grows out
 * of that panel's side and not out of the middle of the page. A press
 * anywhere else closes it.
 */
export function PickerBeside({ anchor, onClose, children }: PickerBesideProps) {
  const box = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const place = () => {
      const node = box.current
      const from = anchor.current?.getBoundingClientRect()
      if (!node || !from) return
      const left = Math.min(from.right + GAP, window.innerWidth - EDGE - 320)
      node.style.left = `${left}px`
      node.style.width = `${Math.min(880, window.innerWidth - EDGE - left)}px`
      // Level with the panel's top, unless that would push its foot off the page.
      node.style.top = `${Math.max(EDGE, Math.min(from.top, window.innerHeight - EDGE - node.offsetHeight))}px`
    }
    place()
    // Its height changes with the tab and with each upload.
    const sized = new ResizeObserver(place)
    if (box.current) sized.observe(box.current)
    window.addEventListener('resize', place)
    return () => {
      sized.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [anchor])

  return (
    <div className="fixed inset-0 z-50 bg-black/30" onClick={onClose}>
      <div
        ref={box}
        className="absolute"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          // The page behind is covered and takes no press, so Tab must not walk out onto it either.
          if (event.key !== 'Tab') return
          const stops = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(
            (node) => !node.hasAttribute('disabled') && node.tabIndex >= 0 && node.getClientRects().length > 0,
          )
          if (stops.length === 0) return event.preventDefault()
          const at = stops.indexOf(document.activeElement as HTMLElement)
          const leaving = event.shiftKey ? at <= 0 : at === stops.length - 1
          if (!leaving) return
          event.preventDefault()
          stops[event.shiftKey ? stops.length - 1 : 0].focus()
        }}
      >
        {children}
      </div>
    </div>
  )
}

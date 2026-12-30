import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Space between the control and its bubble, and between the bubble and the window's edges. */
const GAP_PX = 8
/** How long the pointer rests on a control before its name shows, so a pass across the row shows nothing. */
const REST_MS = 120

/**
 * Where the bubble goes: centred over the control, slid back inside the window
 * where it would not fit, and under the control where there is no room above.
 */
function placeTip(anchor: { left: number; top: number; bottom: number; width: number }, tip: { width: number; height: number }, viewport: { width: number }, gap = GAP_PX): { left: number; top: number } {
  const centred = anchor.left + anchor.width / 2 - tip.width / 2
  const left = Math.max(gap, Math.min(centred, viewport.width - gap - tip.width))
  const above = anchor.top - gap - tip.height
  return { left, top: above >= gap ? above : anchor.bottom + gap }
}

/**
 * The name of a control, in a small dark bubble over it while the pointer
 * rests on it or the keyboard is on it. It takes the place of the browser's
 * own `title` hint, which is slow, unstyled and lands on whatever is under it.
 *
 * The bubble is drawn on the body, so a row that scrolls or fades at its ends
 * does not cut it off. It only repeats a name the control already carries for
 * screen readers, so it is hidden from them. Wraps exactly one element.
 */
export function Tip({ label, children }: { label: string | null | undefined; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const timer = useRef<number | null>(null)

  function wait() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  function show(after: number) {
    wait()
    timer.current = window.setTimeout(() => setOpen(true), after)
  }
  function hide() {
    wait()
    setOpen(false)
  }

  useEffect(() => wait, [])

  // Placed before it is painted, and written straight to the element, as the menus are.
  useLayoutEffect(() => {
    const anchor = wrap.current?.firstElementChild
    const tip = bubble.current
    if (!open || !anchor || !tip) return
    const { left, top } = placeTip(anchor.getBoundingClientRect(), { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth })
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
  }, [open, label])

  // Anything that moves the control out from under the bubble, or Escape, puts it away.
  useEffect(() => {
    if (!open) return
    const away = () => setOpen(false)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') away()
    }
    document.addEventListener('scroll', away, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', away)
    return () => {
      document.removeEventListener('scroll', away, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', away)
    }
  }, [open])

  return (
    // No box of its own: the control stays a direct item of the row it sits in.
    // The wrapper stays while there is no name to show, so a control whose name
    // comes and goes (a chip hides it while its menu is open) is never rebuilt:
    // rebuilding it would drop the keyboard focus it holds.
    <span
      ref={wrap}
      className="contents"
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') show(REST_MS)
      }}
      onPointerLeave={hide}
      // A press opens a menu or changes the value: the name has done its work.
      onPointerDown={hide}
      onFocus={(event) => {
        if (event.target instanceof Element && event.target.matches(':focus-visible')) show(0)
      }}
      onBlur={hide}
    >
      {children}
      {open && label
        ? createPortal(
            <div
              ref={bubble}
              aria-hidden
              style={{ left: 0, top: 0 }}
              className="pointer-events-none fixed z-[90] max-w-64 origin-bottom animate-pop-in motion-reduce:animate-none rounded-xl bg-[#131416] px-3 py-1.5 text-sm leading-5 font-medium text-ink shadow-[0_8px_24px_rgb(0_0_0/0.55)]"
            >
              {label}
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}

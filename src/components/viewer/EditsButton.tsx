import { ChevronDown, ChevronUp, History } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useStudio } from '../../studio/store'
import { AppliedEdits } from './AppliedEdits'
import { editCountLabel, popoverRoom } from './editList'
import { EDITS_BUTTON } from './toolbarStyles'
import { useDismiss } from '../../ui/useDismiss'

/**
 * The count of edits on the video, opening the list of them in a popover
 * under the button. The popover is not modal: the room behind it stays in
 * sight and in reach, and pressing anywhere in it puts the popover away.
 */
export function EditsButton() {
  const count = useStudio((s) => s.layers.length)
  // The edits belong to the video on the stage; one being read in is about to replace it.
  const opening = useStudio((s) => s.opening !== null)
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const titleId = useId()

  /** Close and hand focus back to the button, for the ways of closing that leave focus with nowhere to be. */
  const closeToButton = useCallback(() => {
    setOpen(false)
    buttonRef.current?.focus({ preventScroll: true })
  }, [])

  // Fit the popover between its button and the foot of the stage, and move focus into it.
  useLayoutEffect(() => {
    if (!open) return
    const button = buttonRef.current
    const popover = popoverRef.current
    if (!button || !popover) return
    // The stage clips at its rounded edge, so the popover must end inside it.
    const stage = button.closest('main')
    const fit = () => {
      const floor = stage ? stage.getBoundingClientRect().bottom : window.innerHeight
      popover.style.maxHeight = `${popoverRoom(button.getBoundingClientRect().bottom, floor)}px`
    }
    fit()
    popover.focus({ preventScroll: true })
    const observer = new ResizeObserver(fit)
    observer.observe(stage ?? document.documentElement)
    return () => observer.disconnect()
  }, [open])

  useDismiss({ open, inside: [wrapRef], onOutsidePress: () => setOpen(false), onEscape: closeToButton })

  useEffect(() => {
    if (!open) return
    // Another video starting to open, or the last edit going (by undo), leaves nothing to list.
    return useStudio.subscribe((s) => {
      if (s.opening !== null || s.layers.length === 0) setOpen(false)
    })
  }, [open])

  const Chevron = open ? ChevronUp : ChevronDown

  return (
    <div ref={wrapRef} className="relative flex">
      <button
        ref={buttonRef}
        type="button"
        className={EDITS_BUTTON}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        disabled={count === 0 || opening}
        onClick={() => setOpen((was) => !was)}
      >
        <History size={16} aria-hidden="true" />
        {editCountLabel(count)}
        <Chevron size={16} className="text-white/50" aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          // Right edges level with the button's. Above the picture, the timeline and what floats on them (60 at most).
          className="absolute top-full right-0 z-[70] mt-2 flex w-[22.5rem] flex-col overflow-hidden rounded-card border border-white/5 bg-well shadow-[0_24px_64px_rgb(0_0_0/0.6)] outline-none"
        >
          <AppliedEdits titleId={titleId} onClose={closeToButton} />
        </div>
      ) : null}
    </div>
  )
}

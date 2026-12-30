import { useEffect, useRef, type MouseEvent, type RefObject } from 'react'

export interface ModalDialogProps {
  ref: RefObject<HTMLDialogElement | null>
  onClose: () => void
  onClick: (event: MouseEvent<HTMLDialogElement>) => void
}

/**
 * What a native `<dialog>` needs to be a modal that follows `open`: it is
 * shown and closed with the flag, Escape closes it (the browser's own), and so
 * does a click on the backdrop. The browser keeps focus inside and makes the
 * page behind inert. Spread the result on the `<dialog>`.
 */
export function useModalDialog(open: boolean, onClose: () => void): ModalDialogProps {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return {
    ref,
    onClose,
    onClick: (event) => {
      // A click on the backdrop lands on the dialog element itself.
      if (event.target === ref.current) onClose()
    },
  }
}

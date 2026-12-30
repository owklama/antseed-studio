import { X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { IconButton } from './Button'
import { useModalDialog } from './useModalDialog'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Buttons along the bottom edge. */
  footer?: ReactNode
  /**
   * Where the window sits. A window whose height changes while it is open
   * (tabs, steps) hangs from the top, so its title and tabs stay where they are.
   */
  anchor?: 'center' | 'top'
}

/**
 * A modal built on the native <dialog>, which gives focus trapping, Escape to
 * close and an inert page behind it without extra code.
 */
export function Dialog({ open, onClose, title, children, footer, anchor = 'center' }: DialogProps) {
  const modal = useModalDialog(open, onClose)
  const titleId = useId()

  return (
    <dialog
      {...modal}
      aria-labelledby={titleId}
      className={`${anchor === 'top' ? 'mx-auto mt-[max(1rem,min(9vh,calc((100vh-46rem)/2)))] mb-4 max-h-[calc(100vh-2rem)] overflow-y-auto scroll-thin' : 'm-auto'} w-[min(30rem,calc(100vw-2rem))] rounded-panel border border-line bg-well p-0 text-ink shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm`}
    >
      <div className="flex items-center justify-between pt-4 pr-4 pl-6">
        <h2 id={titleId} className="font-display text-xl font-semibold">{title}</h2>
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>
      <div className="px-6 pt-3 pb-5 text-ink-2">{children}</div>
      {footer ? <div className="flex justify-end gap-2 px-6 pb-5">{footer}</div> : null}
    </dialog>
  )
}

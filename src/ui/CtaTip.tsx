import type { ReactNode } from 'react'

interface CtaTipProps {
  /** Ties the bubble to its button with `aria-describedby`. */
  id: string
  /** Stay open without the pointer: for something that just went wrong, which must not be missed. */
  open?: boolean
  /** A problem is outlined in red. */
  problem?: boolean
  children: ReactNode
}

/**
 * The bubble over a call-to-action button: why it is off, or what a press
 * will do. A foot holds only its controls, so these words live here and show
 * while the pointer is on the button, which works on a disabled button too.
 * The parent must be `group/cta relative` and wrap the button.
 */
export function CtaTip({ id, open = false, problem = false, children }: CtaTipProps) {
  return (
    // The padding under the panel joins it to the button, so the pointer can travel onto a link inside it.
    <div
      className={`absolute inset-x-0 bottom-full z-20 pb-2 transition-opacity duration-150 group-hover/cta:visible group-hover/cta:opacity-100 group-focus-within/cta:visible group-focus-within/cta:opacity-100 ${open ? 'visible opacity-100' : 'invisible opacity-0'}`}
    >
      <div
        id={id}
        className={`tnum flex flex-col gap-1.5 rounded-xl border bg-[#1c1e21] px-3 py-2.5 text-center text-xs leading-4 text-balance text-ink shadow-[0_12px_30px_rgb(0_0_0/0.6)] ${problem ? 'border-danger/40' : 'border-white/10'}`}
      >
        {children}
      </div>
    </div>
  )
}

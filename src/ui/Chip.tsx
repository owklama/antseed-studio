import type { ReactNode } from 'react'

/**
 * The look of a chip, for the one place that needs it on another element (a
 * button that opens a menu). Everything else uses `Chip`.
 */
export const CHIP_LOOK =
  'inline-flex h-6 items-center rounded-[6px] border border-white/10 bg-black/40 text-xs leading-4 font-medium ' +
  'shadow-[inset_0_2px_3px_rgb(255_255_255/0.05)] backdrop-blur-xl'

interface ChipProps {
  tone?: 'ink' | 'seed' | 'danger'
  /** Announce a change of the words to screen readers: for a chip that reports progress. */
  live?: boolean
  children: ReactNode
}

/** A small frosted label on a picture: a length, a price, a state. */
export function Chip({ tone = 'ink', live = false, children }: ChipProps) {
  const colour = tone === 'seed' ? 'text-seed' : tone === 'danger' ? 'text-danger' : 'text-ink'
  return (
    <span role={live ? 'status' : undefined} className={`tnum px-2 ${CHIP_LOOK} ${colour}`}>
      {children}
    </span>
  )
}

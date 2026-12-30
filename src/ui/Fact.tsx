import type { ReactNode } from 'react'

interface FactProps {
  label: string
  children: ReactNode
  /** Put the value under the label, for one too long to share a line (a wallet address). Cells only. */
  stacked?: boolean
  /** `cell`: a filled cell, in a dialog. `row`: a plain line with a rule above it, in a side panel or a long list. */
  variant?: 'cell' | 'row'
}

/** One fact: the label at the left and the value at the right. Goes inside a <dl>. */
export function Fact({ label, children, stacked = false, variant = 'cell' }: FactProps) {
  if (variant === 'row') {
    return (
      <div className="flex items-baseline justify-between gap-4 border-t border-white/6 py-2 first:border-t-0">
        <dt className="shrink-0 text-xs text-ink/50">{label}</dt>
        <dd className="tnum min-w-0 text-right text-sm break-words">{children}</dd>
      </div>
    )
  }
  if (stacked) {
    return (
      <div className="rounded-ctl bg-raised px-3 py-2.5">
        <dt className="text-ink-3">{label}</dt>
        <dd className="mt-0.5 font-medium break-all text-ink select-all">{children}</dd>
      </div>
    )
  }
  return (
    <div className="flex h-11 items-center justify-between gap-4 rounded-ctl bg-raised px-3">
      <dt className="shrink-0 text-ink-3">{label}</dt>
      <dd className="tnum min-w-0 truncate font-medium text-ink">{children}</dd>
    </div>
  )
}

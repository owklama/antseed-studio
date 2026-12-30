import type { ReactNode } from 'react'

export type BadgeTone = 'seed' | 'pink' | 'quiet' | 'plain'

const TONES: Record<BadgeTone, string> = {
  seed: 'border-seed/30 bg-seed/15 text-seed',
  pink: 'border-[#ff6b8b]/30 bg-[#ff6b8b]/15 text-[#ff6b8b]',
  // For things that are not there yet, or not on.
  quiet: 'border-white/10 bg-white/6 text-white/60',
  // A plain word about the thing beside it: where a file came from.
  plain: 'border-transparent bg-white/8 text-ink-2',
}

const SIZES = {
  sm: 'h-[18px] px-[7px]',
  md: 'h-6 px-2.5',
}

interface BadgeProps {
  tone?: BadgeTone
  size?: keyof typeof SIZES
  /** Set on a picture: darker behind the word, and blurred, so it reads over any footage. */
  onPicture?: boolean
  className?: string
  children: ReactNode
}

/** A small pill with one or two words in it: New, Free, Soon, Not live. */
export function Badge({ tone = 'quiet', size = 'sm', onPicture = false, className = '', children }: BadgeProps) {
  const surface = onPicture && tone !== 'seed' && tone !== 'pink' ? 'border-white/10 bg-black/50 text-white/70 backdrop-blur-sm' : `${TONES[tone]} ${onPicture ? 'backdrop-blur-sm' : ''}`
  return <span className={`inline-flex shrink-0 items-center rounded-full border text-xs leading-none font-medium ${SIZES[size]} ${surface} ${className}`}>{children}</span>
}

import type { CSSProperties } from 'react'
import type { Brand } from './brands'

interface BrandMarkProps {
  brand: Brand
  /** Gives the mark its size (`size-5`) and, through the text colour, its colour. */
  className?: string
}

/**
 * A maker's mark in the current text colour. Drawn as a mask over a block of
 * that colour, so the one drawing can be grey at rest, the accent under the
 * pointer and white on a card without a copy for each. Decoration: the
 * model's name is always written beside it.
 */
export function BrandMark({ brand, className = '' }: BrandMarkProps) {
  // Double quotes around the address: the build inlines these drawings as data addresses that use single ones.
  // Handed over as a variable so the stylesheet writes the mask rule (and any prefixed twin) once, not every mark.
  const style = { '--mark': `url("${brand.src}")` } as CSSProperties
  return (
    <span
      aria-hidden="true"
      data-brand={brand.id}
      // Forced colours repaint backgrounds, which would blank the block the mark is cut from.
      className={`inline-block shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat] forced-colors:bg-[CanvasText] ${className}`}
      style={style}
    />
  )
}

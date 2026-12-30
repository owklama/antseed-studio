import { BrandMark } from '../../assets/brands/BrandMark'
import { brandFor } from '../../assets/brands/brands'

interface ModelMarkProps {
  /** The family's name: "Seedance 2.0". It picks the maker's mark; the name itself is always printed beside it. */
  name: string
  /** One or two letters, shown when we hold no mark for the maker. */
  monogram: string
  size?: 'md' | 'sm' | 'xs'
}

/**
 * The mark of the company behind a model, on a small tile. A family whose
 * maker has no mark in `src/assets/brands` gets its monogram instead, never
 * another company's logo.
 */
export function ModelMark({ name, monogram, size = 'md' }: ModelMarkProps) {
  const brand = brandFor(name)
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center font-display font-semibold tracking-[-0.02em] ${
        size === 'md' ? 'size-10 rounded-[10px] bg-white/8 text-sm' : size === 'sm' ? 'size-8 rounded-strip bg-white/8 text-xs' : 'size-5 text-xs'
      }`}
    >
      {brand ? <BrandMark brand={brand} className={size === 'md' ? 'size-5' : 'size-4'} /> : monogram}
    </span>
  )
}

import { useEffect, useState, type RefObject } from 'react'

export interface ScrollEdges {
  /** There is more behind the left edge, or the top one of a column. */
  before: boolean
  /** There is more behind the right edge, or the bottom one of a column. */
  after: boolean
}

/**
 * Which ends of a box that scrolls have more behind them: a row that scrolls
 * sideways, or with `'y'` a column that scrolls up and down. Measured when
 * the box scrolls, when it or the window changes size, and when what is in it
 * changes.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>, axis: 'x' | 'y' = 'x'): ScrollEdges {
  const [more, setMore] = useState<ScrollEdges>({ before: false, after: false })

  useEffect(() => {
    const row = ref.current
    if (!row) return
    const measure = () => {
      const at = axis === 'x' ? row.scrollLeft : row.scrollTop
      const seen = axis === 'x' ? row.clientWidth : row.clientHeight
      const all = axis === 'x' ? row.scrollWidth : row.scrollHeight
      const before = at > 4
      const after = at + seen < all - 4
      setMore((was) => (was.before === before && was.after === after ? was : { before, after }))
    }
    // Fires once when it starts watching, and again whenever the row or the window changes size.
    const sizes = new ResizeObserver(measure)
    sizes.observe(row)
    // A row that is already full does not change size when its contents do.
    const contents = new MutationObserver(measure)
    contents.observe(row, { childList: true, subtree: true, characterData: true })
    row.addEventListener('scroll', measure, { passive: true })
    return () => {
      sizes.disconnect()
      contents.disconnect()
      row.removeEventListener('scroll', measure)
    }
  }, [ref, axis])

  return more
}

/** How wide the fade over a hidden end is. */
const FADE = '2rem'

/** A mask that fades out each end with more behind it, so a cut-off item reads as "there is more" and not as a mistake. */
export function edgeFade({ before, after }: ScrollEdges, axis: 'x' | 'y' = 'x'): string | undefined {
  if (!before && !after) return undefined
  return `linear-gradient(to ${axis === 'x' ? 'right' : 'bottom'}, transparent, #000 ${before ? FADE : '0px'}, #000 calc(100% - ${after ? FADE : '0px'}), transparent)`
}

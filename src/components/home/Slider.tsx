import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { prefersReducedMotion } from '../../lib/motion'
import { edgeFade, useScrollEdges } from '../../ui/useScrollEdges'

interface SliderProps {
  /** The list items. */
  children: ReactNode
  /** How far down the arrows sit, so they centre on the pictures and not on the words under them. */
  arrowTop: string
  /** What the arrows move, for their names: "tools" gives "Earlier tools" and "More tools". */
  things: string
}

const ARROW =
  'absolute z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-white/10 bg-[#1b1c1f]/90 text-white shadow-[0_4px_16px_rgb(0_0_0/0.5)] backdrop-blur-sm transition-colors hover:bg-[#2a2b2f]'

/**
 * A row that slides sideways. No scrollbar: a round arrow sits over each end
 * that has more behind it, and the row still moves by wheel, touch and the
 * keyboard's own scrolling. An arrow moves most of a row's width, and the row
 * settles on the edge of a card.
 */
export function Slider({ children, arrowTop, things }: SliderProps) {
  const ref = useRef<HTMLUListElement>(null)
  const more = useScrollEdges(ref)

  const slide = (direction: 1 | -1) => {
    const row = ref.current
    if (!row) return
    const calm = prefersReducedMotion()
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' })
  }

  return (
    <div className="relative">
      {/* Padding and the matching negative margin leave room for a focus ring, which a scrolling box would otherwise clip. */}
      <ul
        ref={ref}
        className="scroll-none -mx-2 flex snap-x scroll-px-2 gap-4 overflow-x-auto px-2 pt-2 pb-3"
        // An end with more behind it fades out, so the card it cuts reads as "there is more".
        style={{ maskImage: edgeFade(more) }}
      >
        {children}
      </ul>
      {more.before ? (
        <button type="button" aria-label={`Earlier ${things}`} onClick={() => slide(-1)} className={`${ARROW} left-2`} style={{ top: arrowTop }}>
          <ChevronLeft size={22} aria-hidden />
        </button>
      ) : null}
      {more.after ? (
        <button type="button" aria-label={`More ${things}`} onClick={() => slide(1)} className={`${ARROW} right-2`} style={{ top: arrowTop }}>
          <ChevronRight size={22} aria-hidden />
        </button>
      ) : null}
    </div>
  )
}

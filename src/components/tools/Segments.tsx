import { useLayoutEffect, useRef } from 'react'
import { useRadioGroup } from '../../ui/useRadioGroup'

interface SegmentsProps<T extends string> {
  /** Names the group for screen readers. */
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  className?: string
  /** One pill slides along the bar: it rests on the choice and travels to a new one when it is picked. */
  bubbles?: boolean
}

/**
 * A row of two or three choices of which one is always on, drawn as one bar.
 * A radio group: Tab reaches the chosen one, and the arrow keys move the
 * choice along the row.
 */
export function Segments<T extends string>({ label, value, options, onChange, className = '', bubbles = false }: SegmentsProps<T>) {
  const barRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const placed = useRef(false)

  /** Put the pill on the chosen one. */
  function rest() {
    const pill = pillRef.current
    const target = barRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (!pill || !target) return
    // The first time it simply appears on the choice; after that it travels.
    pill.style.transitionProperty = placed.current ? '' : 'opacity'
    pill.style.width = `${target.offsetWidth}px`
    pill.style.translate = `${target.offsetLeft}px 0`
    pill.style.opacity = '1'
    placed.current = true
  }

  // Follows the choice when it changes, from here or from anywhere else.
  useLayoutEffect(() => {
    if (bubbles) rest()
  })

  const { group, radio } = useRadioGroup({ label, value, values: options.map((option) => option.value), onChange })

  return (
    <div
      {...group}
      className={bubbles ? `relative isolate flex h-10 rounded-xl bg-white/5 p-1 ${className}` : `flex h-8 gap-1 rounded-ctl bg-white/5 ${className}`}
      ref={barRef}
    >
      {bubbles ? (
        <span
          ref={pillRef}
          aria-hidden="true"
          // The curve runs a touch past the choice and settles back, as the top bar's pill does.
          className="pointer-events-none absolute inset-y-1 left-0 -z-10 rounded-lg bg-white/10 opacity-0 transition-[translate,width,opacity] duration-300 ease-[cubic-bezier(0.3,1.25,0.5,1)] motion-reduce:transition-none"
        />
      ) : null}
      {options.map((option) => {
        const chosen = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            {...radio(option.value)}
            className={
              bubbles
                ? `shrink-0 rounded-lg px-4 text-sm leading-5 font-medium transition-colors duration-200 ${
                    chosen ? 'text-ink' : 'text-ink-3 hover:text-ink'
                  }`
                : `min-w-0 flex-1 rounded-strip px-2 text-xs leading-4 font-medium transition-colors ${
                    chosen ? 'bg-white/10 text-ink' : 'text-ink/50 hover:text-ink'
                  }`
            }
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

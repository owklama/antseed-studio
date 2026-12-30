import { ChevronRight } from 'lucide-react'
import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { Tip } from '../../ui/Tip'
import { FloatingMenu, type MenuOption } from './FloatingMenu'

/** One setting in a single bar of settings: a small picture and the value, sharing the bar's width with the others. */
export const INLINE =
  'inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-sm leading-5 font-medium whitespace-nowrap transition-colors hover:bg-white/8'
/** What a cell looks like, pressable or not: a quiet name over the value. */
const CELL = 'min-h-[54px] rounded-ctl bg-white/5 px-3 py-2 text-left'
/** A chip in a row of settings: one line, as tall as the others in the row. */
export const CHIP =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white/5 px-3 text-sm leading-5 font-medium whitespace-nowrap transition-colors hover:bg-white/10'
const CELL_LABEL = 'block text-xs leading-4 font-medium text-ink/50'
const CELL_VALUE = 'block truncate text-sm leading-5 font-medium tracking-[0.1px]'
const CELL_VALUE_WRAP = 'block text-sm leading-5 font-medium tracking-[0.1px] break-words'

interface OptionCellProps {
  label: string
  value: string
  options: readonly MenuOption[]
  onChange: (value: string) => void
  /** A quiet remark at the top of the menu, opposite the setting's name. */
  menuNote?: string
  /** Take the whole row. A chip takes room for a longer value instead. */
  wide?: boolean
  /** A chip is one line: a small picture and the value, for a row of settings under a prompt. Its menu opens upward. */
  variant?: 'cell' | 'chip' | 'inline'
  /** A chip's small picture. */
  icon?: ReactNode
  /** Open the menu upward from the cell, in place of beside the column. A chip always does. */
  above?: boolean
  /** How the menu lays its options out. A slider stays open while it is moved. */
  layout?: 'list' | 'grid' | 'slider'
}

/**
 * A cell that shows one setting and changes it through a menu that opens
 * beside the column. The cell is the menu's button: it says whether the menu
 * is open, and gets the focus back when the menu closes.
 */
export function OptionCell({ label, value, options, onChange, menuNote, wide = false, variant = 'cell', icon, above = false, layout = 'list' }: OptionCellProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const current = options.find((option) => option.value === value)

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) ref.current?.focus()
  }, [])

  return (
    <>
      {/* A chip shows only its value, so its name comes up over it. A cell already carries its name. */}
      <Tip label={variant !== 'cell' && !open ? label : null}>
      <button
        ref={ref}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={(event) => {
          // The menu opens to the right, so the right arrow opens it too, as the down arrow does.
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowRight')) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={
          variant === 'inline'
            ? `${INLINE} ${open ? 'bg-white/8' : ''}`
            : variant === 'chip'
            ? `${CHIP} ${open ? 'bg-white/10' : ''}`
            : `flex items-center gap-2 transition-colors hover:bg-white/8 ${CELL} ${open ? 'bg-white/8' : ''} ${wide ? 'col-span-2' : ''}`
        }
      >
        {variant !== 'cell' ? (
          <>
            {icon}
            <span className="sr-only">{label}</span>
            <span className={`truncate ${wide ? 'max-w-36' : 'max-w-40'}`}>{current ? current.label : value}</span>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1">
              <span className={CELL_LABEL}>{label}</span>
              <span className={CELL_VALUE}>{current ? current.label : value}</span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-ink/50" aria-hidden />
          </>
        )}
      </button>
      </Tip>
      <FloatingMenu
        id={menuId}
        open={open}
        anchorRef={ref}
        side={variant !== 'cell' || above ? 'above' : 'beside'}
        layout={layout}
        onClose={close}
        title={label}
        note={menuNote}
        options={options}
        value={value}
        onChoose={(next) => {
          onChange(next)
          if (layout !== 'slider') close(true)
        }}
      />
    </>
  )
}

interface StaticCellProps {
  term: string
  /** A quiet remark after the value, on the same line: who is paid. */
  aside?: string
  /** Tell screen readers when the value changes, for a value that follows other choices. */
  live?: boolean
  wide?: boolean
  /** Let a long value run onto a second line instead of being cut short: for a price, which must be read whole. */
  wrap?: boolean
  children: ReactNode
}

/** A cell that only shows a fact. A term and its value: put it inside a <dl>. */
export function StaticCell({ term, aside, live = false, wide = false, wrap = false, children }: StaticCellProps) {
  return (
    // A grid, so the remark can sit beside the value while both stay direct children of the group, as a <dl> wants.
    <div className={`grid grid-cols-[auto_minmax(0,1fr)] content-center items-baseline gap-x-1.5 ${CELL} ${wide ? 'col-span-2' : ''}`}>
      <dt className={`col-span-2 ${CELL_LABEL}`}>{term}</dt>
      <dd
        className={`tnum ${wrap ? CELL_VALUE_WRAP : CELL_VALUE} ${aside ? '' : 'col-span-2'}`}
        aria-live={live ? 'polite' : undefined}
      >
        {children}
      </dd>
      {aside ? (
        <dd className="truncate text-xs leading-5 text-ink/50" title={aside}>
          {aside}
        </dd>
      ) : null}
    </div>
  )
}

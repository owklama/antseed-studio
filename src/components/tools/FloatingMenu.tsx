import { Check } from 'lucide-react'
import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { moveIndex, positionMenu } from './menu'
import { useDismiss } from '../../ui/useDismiss'

export interface MenuOption {
  value: string
  label: string
  /** A second, quieter line under the name. */
  description?: string
  /** A small picture at the start of the row. */
  icon?: ReactNode
  /** A quiet word or two at the end of the row, before the check: a price. */
  aside?: string
}

interface MenuCardProps {
  id: string
  /** The setting's name, at the top of the card. */
  title: string
  /** A quiet remark opposite the title: "Source 1080p". */
  note?: string
  options: readonly MenuOption[]
  value: string
  onChoose: (value: string) => void
  /** Wider, for rows that carry a picture and a price. */
  wide?: boolean
  /**
   * How the options are laid out: one under another, two abreast for short
   * names with a small picture, or along a slider for a run of numbers.
   */
  layout?: 'list' | 'grid' | 'slider'
  ref?: Ref<HTMLDivElement>
  style?: CSSProperties
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  onKeyUp?: (event: KeyboardEvent<HTMLDivElement>) => void
}

/**
 * The card of a menu: a title and one row per option, the chosen one marked.
 * It is a menu of radio items: one is always chosen, and choosing closes it.
 * Only the card; `FloatingMenu` puts it on screen and gives it the keyboard.
 */
export function MenuCard({
  id,
  title,
  note,
  options,
  value,
  onChoose,
  wide = false,
  layout = 'list',
  ref,
  style,
  onKeyDown,
  onKeyUp,
}: MenuCardProps) {
  if (layout === 'slider') {
    return <SliderCard id={id} title={title} note={note} options={options} value={value} onChoose={onChoose} ref={ref} style={style} onKeyDown={onKeyDown} />
  }
  const grid = layout === 'grid'
  return (
    <div
      ref={ref}
      id={id}
      role="menu"
      aria-label={title}
      style={style}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      className={`fixed z-50 flex flex-col gap-2 rounded-ctl border border-white/5 bg-well px-1.5 pt-2 pb-1.5 shadow-[0_18px_48px_rgb(0_0_0/0.7)] ${
        wide ? 'w-[22.5rem]' : grid ? 'w-72' : 'w-62'
      }`}
    >
      <div className="flex h-7 items-center justify-between gap-3 px-2">
        <p className="text-sm leading-4 font-medium text-ink/50">{title}</p>
        {note ? <p className="tnum text-sm leading-4 text-ink-3">{note}</p> : null}
      </div>
      <div className={grid ? 'grid grid-cols-2 gap-0.5' : 'flex flex-col gap-0.5'}>
        {options.map((option) => {
          const chosen = option.value === value
          const tall = !grid && (option.description !== undefined || option.icon !== undefined)
          return (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={chosen}
              // Focus is moved between the rows with the arrow keys, not Tab.
              tabIndex={-1}
              title={grid ? option.description : undefined}
              onClick={() => onChoose(option.value)}
              // The ring is drawn inside the row: the rows are 2px apart, and an outer ring would sit on its neighbours.
              className={`flex min-h-9 w-full items-center gap-2 rounded-strip px-2 text-left text-sm leading-4 font-medium transition-colors hover:bg-white/5 focus-visible:-outline-offset-2 ${
                tall ? 'py-2' : ''
              }`}
            >
              {option.icon ? (
                <span className={grid ? 'flex w-5 shrink-0 items-center justify-center text-ink-2' : 'flex size-8 shrink-0 items-center justify-center rounded-strip bg-white/8'}>{option.icon}</span>
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{option.label}</span>
                {option.description && !grid ? (
                  <span className="mt-0.5 block text-xs leading-4 font-normal text-ink/50">{option.description}</span>
                ) : null}
              </span>
              {option.aside ? (
                <span className="tnum max-w-28 shrink-0 text-right text-xs leading-4 font-normal text-ink/50">
                  {option.aside}
                </span>
              ) : null}
              <Check size={16} className={`shrink-0 ${chosen ? '' : 'invisible'}`} aria-hidden />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** At most five marks under the track: the ends and evenly spread ones between. */
function marks(count: number): number[] {
  if (count <= 5) return Array.from({ length: count }, (_, index) => index)
  return [0, 1, 2, 3, 4].map((step) => Math.round((step * (count - 1)) / 4))
}

/**
 * The card for a run of numbers: the chosen one written large, over a track
 * to drag along. A real range input lies over the track, so the pointer and
 * the arrow keys work as on any slider. The card stays open while it moves.
 */
function SliderCard({ id, title, note, options, value, onChoose, ref, style, onKeyDown }: MenuCardProps) {
  const at = Math.max(0, options.findIndex((option) => option.value === value))
  const last = Math.max(1, options.length - 1)
  const chosen = options[at]
  const share = at / last
  return (
    <div
      ref={ref}
      id={id}
      role="group"
      aria-label={title}
      style={style}
      onKeyDown={onKeyDown}
      className="fixed z-50 w-[19rem] rounded-ctl border border-white/5 bg-well p-3.5 shadow-[0_18px_48px_rgb(0_0_0/0.7)]"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm leading-4 font-medium text-ink/50">{title}</p>
        {note ? <p className="tnum text-xs text-ink-3">{note}</p> : null}
      </div>
      <p className="tnum mt-2 flex items-baseline gap-2 text-xl leading-7 font-medium text-ink">
        {chosen?.label}
        {chosen?.description ? <span className="text-sm font-normal text-ink/50">{chosen.description}</span> : null}
      </p>
      <div className="relative mt-3 h-10 rounded-lg bg-white/6">
        {/* The marks and the thumb share one inset, so the thumb's bar sits on a mark at each end. */}
        <div className="pointer-events-none absolute inset-y-0 right-4 left-4" aria-hidden="true">
          {marks(options.length).map((index) => (
            <span key={index} className="absolute top-1/2 size-1 -translate-1/2 rounded-full bg-white/30" style={{ left: `${(index / last) * 100}%` }} />
          ))}
          <span
            className="absolute inset-y-0 flex w-8 -translate-x-1/2 items-center justify-center rounded-lg bg-[#3a3c40] shadow-[0_2px_8px_rgb(0_0_0/0.4)] transition-[left] duration-150 ease-out motion-reduce:transition-none"
            style={{ left: `${share * 100}%` }}
          >
            <span className="h-5 w-[3px] rounded-full bg-seed" />
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={options.length - 1}
          step={1}
          value={at}
          aria-label={title}
          aria-valuetext={chosen ? `${chosen.label}${chosen.description ? `, ${chosen.description}` : ''}` : undefined}
          onChange={(event) => onChoose(options[Number(event.target.value)].value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      <div className="relative mx-4 mt-2 h-4" aria-hidden="true">
        {marks(options.length).map((index) => (
          <span key={index} className="tnum absolute -translate-x-1/2 text-xs leading-4 text-ink-3" style={{ left: `${(index / last) * 100}%` }}>
            {parseFloat(options[index].label) || options[index].label}
          </span>
        ))}
      </div>
    </div>
  )
}

interface FloatingMenuProps extends Omit<MenuCardProps, 'ref' | 'style' | 'onKeyDown' | 'onKeyUp'> {
  open: boolean
  /** The control that opened the menu. The menu's top is level with it. */
  anchorRef: RefObject<HTMLElement | null>
  /**
   * Asked to close without a choice. `returnFocus` is true when the keyboard
   * closed it, so focus should go back to the control; a press elsewhere
   * keeps the focus it gave.
   */
  onClose: (returnFocus: boolean) => void
  /** Where the menu opens: beside the tool column, or above a control that sits at the bottom of the window. */
  side?: 'beside' | 'above'
}

/**
 * A menu that floats beside the tool column, level with the control that
 * opened it. It is drawn at the end of the page with a fixed position, so
 * the column's scrolling cannot clip it. While it is open the keyboard is
 * inside it: arrows, Home and End move, Enter and Space choose, Escape and
 * Tab close.
 */
export function FloatingMenu({ open, anchorRef, onClose, side = 'beside', ...card }: FloatingMenuProps) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const menu = ref.current
    const anchor = anchorRef.current
    if (!open || !menu || !anchor) return
    positionMenu(menu, anchor, side)
    const chosen = menu.querySelector<HTMLElement>('[aria-checked="true"]')
    ;(chosen ?? menu.querySelector<HTMLElement>('[role="menuitemradio"], input'))?.focus()
    // The layout too: a card of another layout is a new element, which starts unplaced at the window's corner.
  }, [open, anchorRef, side, card.layout])

  useDismiss({
    open,
    // A press on the control is its own business: it closes the menu itself.
    inside: [ref, anchorRef],
    onOutsidePress: () => onClose(false),
    // The menu was placed from a measurement of the control. Once the column
    // scrolls or the window changes size that is stale, so put the menu away.
    onResize: () => onClose(false),
    onScrollOf: { anchor: anchorRef, close: () => onClose(false) },
  })

  function focusableRows(): HTMLElement[] {
    return Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      // Tab would leave for the end of the page, where the menu is drawn. Go back to the control instead.
      event.preventDefault()
      event.stopPropagation()
      onClose(true)
      return
    }
    const rows = focusableRows()
    // A slider takes the arrows itself; Enter puts it away.
    if (rows.length === 0) {
      if (event.key === 'Enter') {
        // Focus goes back to the control inside this key press: unhandled, the same Enter would press it and open the menu again.
        event.preventDefault()
        onClose(true)
      }
      return
    }
    const at = rows.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Enter' || event.key === ' ') {
      // Taken here and not left to the row's own handling, so the room's
      // shortcuts (Space plays the video) see the key as already used.
      event.preventDefault()
      // Enter chooses now, but not while it is still held from opening the menu.
      // Space chooses when it is let go (below).
      if (event.key === 'Enter' && !event.repeat) rows[at]?.click()
      return
    }
    const next = moveIndex(event.key, at, rows.length)
    if (next === null) return
    event.preventDefault()
    rows[next].focus()
  }

  function onKeyUp(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== ' ') return
    // On release, as a button does. Choosing on the way down would hand the focus back to the
    // control with Space still held, and some browsers would press the control when it came up.
    event.preventDefault()
    const rows = focusableRows()
    rows[rows.indexOf(document.activeElement as HTMLElement)]?.click()
  }

  if (!open) return null
  return createPortal(
    <MenuCard {...card} ref={ref} style={{ left: 0, top: 0 }} onKeyDown={onKeyDown} onKeyUp={onKeyUp} />,
    document.body,
  )
}

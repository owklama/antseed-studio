import { Check, ChevronDown, ChevronRight, Search } from 'lucide-react'
import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { menuSections, type FamilyChoice } from '../../create'
import { moveIndex, positionMenu } from '../tools/menu'
import { CHIP } from '../tools/OptionCell'
import { ModelMark } from './ModelMark'
import { useDismiss } from '../../ui/useDismiss'
import { Switch } from '../../ui/Switch'
import { Tip } from '../../ui/Tip'

const ROW = 'flex h-16 w-full items-center gap-4 rounded-card p-3 text-left'
const ITEM =
  'flex min-h-12 w-full shrink-0 items-center gap-2 rounded-strip px-2 py-2 text-left text-sm leading-4 font-medium transition-colors hover:bg-white/5 focus-visible:-outline-offset-2'

function FamilyItem({ family, chosen, onChoose }: { family: FamilyChoice; chosen: boolean; onChoose: (name: string) => void }) {
  return (
    <button type="button" data-nav aria-pressed={chosen} tabIndex={-1} onClick={() => onChoose(family.name)} className={`${ITEM} ${chosen ? 'bg-white/5' : ''}`}>
      <ModelMark name={family.name} monogram={family.monogram} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{family.name}</span>
        <span className="mt-0.5 block text-xs leading-4 font-normal text-ink/50">{family.sellers === 1 ? '1 seller' : `${family.sellers} sellers`}</span>
      </span>
      <span className={`tnum shrink-0 text-right text-xs leading-4 font-normal ${family.fromUsdc === 0n ? 'text-seed' : 'text-ink/50'}`}>{family.priceText}</span>
      <Check size={16} className={`shrink-0 ${chosen ? '' : 'invisible'}`} aria-hidden />
    </button>
  )
}

export interface FamilyListProps {
  /** The name of the family in use. */
  current: string | null
  /** The families that may be shown: adult-marked ones are already left out unless the switch is on. */
  families: readonly FamilyChoice[]
  /** How many adult-marked models are left out. */
  adultHidden: number
  showAdult: boolean
  onShowAdult: (on: boolean) => void
  onChoose: (name: string) => void
  /** For the tests: start with "More models" open, and with words in its search field. */
  startOpen?: boolean
  startSearch?: string
}

/**
 * What the model menu lists. The families the studio knows by name come
 * first, each with its maker's mark. Everything a seller lists under a raw
 * model id is kept in "More models", closed until asked for, with a field to
 * search it and the switch that lets adult-marked models in.
 */
export function FamilyList({ current, families, adultHidden, showAdult, onShowAdult, onChoose, startOpen, startSearch = '' }: FamilyListProps) {
  const currentIsMore = families.some((family) => family.name === current && !family.named)
  const [open, setOpen] = useState(startOpen ?? currentIsMore)
  const [search, setSearch] = useState(startSearch)
  const groupId = useId()
  const { named, more, moreTotal } = menuSections(families, search)
  const hasMore = moreTotal > 0 || adultHidden > 0 || showAdult

  return (
    <div className="scroll-thin flex min-h-0 flex-col gap-0.5 overflow-y-auto">
      {named.map((family) => (
        <FamilyItem key={family.name} family={family} chosen={family.name === current} onChoose={onChoose} />
      ))}
      {named.length === 0 && !hasMore ? <p className="px-2 py-3 text-xs text-ink-2">No model is on the network right now.</p> : null}

      {hasMore ? (
        <div className={`flex shrink-0 flex-col gap-0.5 ${named.length > 0 ? 'mt-1 border-t border-white/6 pt-1' : ''}`}>
          <button
            type="button"
            data-nav
            tabIndex={-1}
            aria-expanded={open}
            aria-controls={open ? groupId : undefined}
            onClick={() => setOpen((was) => !was)}
            className="flex h-10 w-full shrink-0 items-center gap-2 rounded-strip px-2 text-left text-sm leading-4 font-medium text-ink-2 transition-colors hover:bg-white/5 hover:text-ink focus-visible:-outline-offset-2"
          >
            {open ? <ChevronDown size={16} className="shrink-0" aria-hidden /> : <ChevronRight size={16} className="shrink-0" aria-hidden />}
            <span className="flex-1">More models</span>
            <span className="tnum text-xs font-normal text-ink-3">{moreTotal}</span>
          </button>

          {open ? (
            <div id={groupId} role="group" aria-label="More models" className="flex flex-col gap-0.5">
              <p className="px-2 pb-1 text-xs leading-4 text-ink-3">Listed by sellers under their own model ids. The studio has not tried them.</p>
              {moreTotal > 0 ? (
                <label className="mx-1 mb-1 flex h-9 shrink-0 items-center gap-2 rounded-strip border border-white/8 bg-white/3 px-2.5 text-ink-2 focus-within:border-white/25">
                  <Search size={14} className="shrink-0" aria-hidden />
                  <input
                    type="search"
                    data-nav
                    tabIndex={-1}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label="Search more models"
                    placeholder="Search by model id"
                    className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
                  />
                </label>
              ) : null}
              {more.map((family) => (
                <FamilyItem key={family.name} family={family} chosen={family.name === current} onChoose={onChoose} />
              ))}
              {moreTotal > 0 && more.length === 0 ? <p className="px-2 py-2 text-xs text-ink-2">No model id has “{search.trim()}” in it.</p> : null}

              <label className="mt-1 flex min-h-10 shrink-0 cursor-pointer items-center gap-3 rounded-strip border-t border-white/6 px-2 py-2 text-sm leading-4 hover:bg-white/5">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">Show adult models</span>
                  <span className="mt-0.5 block text-xs leading-4 text-ink/50">
                    {showAdult ? 'Models marked as adult content are listed.' : adultHidden === 0 ? 'None on the network right now.' : adultHidden === 1 ? '1 model is hidden.' : `${adultHidden} models are hidden.`}
                  </span>
                </span>
                <Switch data-nav tabIndex={-1} checked={showAdult} onChange={onShowAdult} />
              </label>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

interface FamilyRowProps extends Omit<FamilyListProps, 'current' | 'startOpen' | 'startSearch'> {
  /** The family in use, or null while there is none to choose. */
  current: FamilyChoice | null
  /** Shown in place of a name when there is no family: "Reading the network…". */
  placeholder: string
  /** One line, for the row of settings under a prompt; its list opens upward. */
  chip?: boolean
}

/**
 * The model that does the work, and the way to change it: a card listing what
 * a browser can buy from right now, each with the price it starts at. The
 * list is as long as the network makes it, so unlike the editor's option
 * menus this one scrolls and can be searched.
 */
export function FamilyRow({ current, families, adultHidden, showAdult, onShowAdult, onChoose, placeholder, chip = false }: FamilyRowProps) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const cardId = useId()

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) button.current?.focus()
  }, [])

  useLayoutEffect(() => {
    const menu = card.current
    const anchor = button.current
    if (!open || !menu || !anchor) return
    positionMenu(menu, anchor, chip ? 'above' : 'beside')
    const first = menu.querySelector<HTMLElement>('[aria-pressed="true"]') ?? menu.querySelector<HTMLElement>('[data-nav]')
    first?.focus()
    first?.scrollIntoView({ block: 'nearest' })
    // "More models", its search and its switch change the card's height after it is placed: keep it inside the window.
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(() => positionMenu(menu, anchor, chip ? 'above' : 'beside'))
    watching.observe(menu)
    return () => watching.disconnect()
  }, [open, chip])

  useDismiss({ open, inside: [card, button], onOutsidePress: () => close(false), onResize: () => close(false) })

  // Arrows and Tab walk the same list: the models, "More models", its search field and its switch. Focus stays in the card.
  function onCardKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
      return
    }
    const stops = Array.from(card.current?.querySelectorAll<HTMLElement>('[data-nav]') ?? [])
    const at = stops.indexOf(document.activeElement as HTMLElement)
    let next: number | null
    if (event.key === 'Tab') next = stops.length === 0 ? null : (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length
    // In the search field, Home and End belong to the text.
    else if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'search' && (event.key === 'Home' || event.key === 'End')) return
    else next = moveIndex(event.key, at, stops.length)
    if (next === null) return
    event.preventDefault()
    stops[next].focus()
    stops[next].scrollIntoView({ block: 'nearest' })
  }

  const face = chip ? (
    <>
      <ModelMark name={current?.name ?? ''} monogram={current?.monogram ?? '–'} size="xs" />
      <span className="sr-only">Model</span>
      <span className="max-w-56 truncate">{current?.name ?? placeholder}</span>
    </>
  ) : (
    <>
      <ModelMark name={current?.name ?? ''} monogram={current?.monogram ?? '–'} />
      <span className="min-w-0 flex-1">
        <span className="block text-xs leading-4 text-ink/50">Model</span>
        <span className="block truncate text-base leading-5 font-medium">{current?.name ?? placeholder}</span>
      </span>
    </>
  )

  // Nothing to choose between, and nothing hidden that the switch could bring in.
  if (families.length < 2 && adultHidden === 0 && !showAdult) return <Tip label={chip ? 'Model' : null}><div className={chip ? CHIP.replace('hover:bg-white/10', '') : ROW}>{face}</div></Tip>

  return (
    <>
      <Tip label={chip && !open ? 'Model' : null}>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowRight')) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={chip ? `${CHIP} pl-2 ${open ? 'bg-white/10' : ''}` : `${ROW} transition-colors hover:bg-white/5 ${open ? 'bg-white/5' : ''}`}
      >
        {face}
        <ChevronRight size={16} className="shrink-0 text-ink/50" aria-hidden />
      </button>
      </Tip>
      {open
        ? createPortal(
            <div
              ref={card}
              id={cardId}
              role="dialog"
              aria-label="Model"
              style={{ left: 0, top: 0 }}
              onKeyDown={onCardKeyDown}
              className="fixed z-50 flex max-h-[min(34rem,calc(100vh-1rem))] w-[22.5rem] flex-col gap-2 rounded-ctl border border-white/5 bg-well px-1.5 pt-2 pb-1.5 shadow-[0_18px_48px_rgb(0_0_0/0.7)]"
            >
              <div className="flex h-7 shrink-0 items-center justify-between gap-3 px-2">
                <p className="text-sm leading-4 font-medium text-ink/50">Model</p>
                <p className="tnum text-xs text-ink-3">{families.length} on the network now</p>
              </div>
              <FamilyList
                current={current?.name ?? null}
                families={families}
                adultHidden={adultHidden}
                showAdult={showAdult}
                onShowAdult={onShowAdult}
                onChoose={(name) => {
                  onChoose(name)
                  close(true)
                }}
              />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

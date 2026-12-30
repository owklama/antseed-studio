import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { usePage } from '../../app/page'
import { createHoverIntent } from './hoverIntent'
import { MenuPanel } from './MenuPanel'
import { openModel, runMenuAction } from './menuActions'
import { cardTop } from './menuLayout'
import { MENUS, MENU_ORDER, type MenuAction, type MenuId, type TopMenu } from './menus'
import { MENU_SURFACE, ModelCard } from './ModelCard'
import type { ModelFamily } from '../../network/modelFamilies'
import { NavWord } from './NavWord'
import { useDismiss } from '../../ui/useDismiss'

/** The menu's left edge, in from the window's: near the mark's own. */
const MENU_LEFT = 8
/** Clear space between the bar's words and the menu. The pointer crosses it without losing the menu. */
const MENU_DROP = 12

const FOCUSABLE = 'button, [href], [tabindex]:not([tabindex="-1"])'

interface OpenMenuProps {
  menu: TopMenu
  labelledBy: string
  onAct: (action: MenuAction) => void
  onPick: (family: ModelFamily) => void
}

/**
 * One open menu: the panel, and the card of the model being pointed at
 * beside it. Mounted fresh for each menu, so "More" and the card start over
 * when the other menu opens.
 */
function OpenMenu({ menu, labelledBy, onAct, onPick }: OpenMenuProps) {
  const [expanded, setExpanded] = useState({ features: false, models: false })
  const [activeModel, setActiveModel] = useState<string | null>(null)
  /** Whether there is more of the menu below the fold of its own scrolling. */
  const [more, setMore] = useState(false)
  /** Whether some of it has scrolled away under its top edge. */
  const [above, setAbove] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const cardId = useId()
  const family = menu.models.find((candidate) => candidate.name === activeModel) ?? null

  function measure() {
    const scroller = scrollRef.current
    if (!scroller) return
    setMore(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 1)
    setAbove(scroller.scrollTop > 1)
  }

  // The list grows when "More" is pressed and the window can change size; both change whether it scrolls.
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild)
    return () => observer.disconnect()
  }, [])

  // Level with the row it describes, but kept whole inside the window.
  useLayoutEffect(() => {
    const card = cardRef.current
    const scroller = scrollRef.current
    if (!card || !scroller || activeModel === null) return
    const row = scroller.querySelector(`[data-model="${CSS.escape(activeModel)}"]`)
    const frame = card.offsetParent
    if (!row || !frame) return
    const frameTop = frame.getBoundingClientRect().top
    const top = cardTop(row.getBoundingClientRect().top, card.offsetHeight, window.innerHeight, frameTop + MENU_DROP)
    card.style.top = `${top - frameTop}px`
  }, [activeModel])

  return (
    <>
      <div className={`relative w-[49.0625rem] overflow-hidden rounded-[20px] ${MENU_SURFACE}`}>
        <div
          ref={scrollRef}
          // As tall as the window allows under the bar; past that the menu scrolls inside itself.
          className="scroll-none max-h-[calc(100dvh-var(--menu-top)-1.75rem)] overflow-y-auto"
          onScroll={measure}
        >
          <MenuPanel
            menu={menu}
            labelledBy={labelledBy}
            expanded={expanded}
            onToggle={(column) => setExpanded((was) => ({ ...was, [column]: !was[column] }))}
            activeModel={activeModel}
            cardId={cardId}
            onModel={setActiveModel}
            onAct={onAct}
            onPick={onPick}
          />
        </div>
        {/* The same at the top, once the menu has been scrolled. */}
        {above ? (
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-linear-to-b from-[#1c1e21] to-transparent"
            aria-hidden="true"
          />
        ) : null}
        {/* Says there is more below, where a scrollbar would. */}
        {more ? (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-[#1c1e21] to-transparent"
            aria-hidden="true"
          />
        ) : null}
      </div>

      {family ? (
        <div ref={cardRef} className="absolute left-[calc(100%+8px)]" style={{ top: MENU_DROP }}>
          <ModelCard id={cardId} family={family} />
        </div>
      ) : null}
    </>
  )
}

/**
 * The timing of opening and closing, with its own note of which menu is
 * open: the timers must decide from what is open when they fire, not from
 * what was open when the component last rendered.
 */
function menuIntent(show: (id: MenuId | null) => void) {
  let now: MenuId | null = null
  const intent = createHoverIntent<MenuId>(
    () => now,
    (id) => {
      now = id
      show(id)
    },
  )
  return { intent, current: () => now }
}

/** A finger cannot hover: what it does on the bar is decided by its presses, not by where it rests. */
const hovers = (event: ReactPointerEvent) => event.pointerType !== 'touch'

/**
 * "Image" and "Video" on the top bar. Each word leads to its page when
 * pressed, and opens a large menu under the bar when pointed at or reached
 * with the keyboard. Only one menu is open at a time.
 */
export function NavMenus() {
  const page = usePage((s) => s.page)
  const [open, setOpen] = useState<MenuId | null>(null)
  const [{ intent, current }] = useState(() => menuIntent(setOpen))
  const navRef = useRef<HTMLDivElement>(null)
  const floatRef = useRef<HTMLDivElement>(null)
  /** Set when a key opened the menu, so focus follows into it. A pointer opening it leaves focus alone. */
  const focusInto = useRef(false)
  /** Set while focus is handed back to a name, so that does not count as reaching it and open the menu again. */
  const handingBack = useRef(false)
  /** The word a finger has just pressed while its menu was closed: that press opens the menu, the next one goes to the page. */
  const touchOpens = useRef<MenuId | null>(null)
  const baseId = useId()
  const triggerId = (id: MenuId) => `${baseId}-${id}`

  useEffect(() => () => intent.dispose(), [intent])

  /** Put focus back on a menu's name without that opening the menu again. */
  const focusTrigger = useCallback(
    (id: MenuId | null) => {
      if (id === null) return
      handingBack.current = true
      document.getElementById(`${baseId}-${id}`)?.focus({ preventScroll: true })
      handingBack.current = false
    },
    [baseId],
  )

  // Hang the menu under the bar's words, and carry focus into it when a key opened it.
  useLayoutEffect(() => {
    if (open === null) return
    const float = floatRef.current
    const nav = navRef.current
    if (!float || !nav) return
    const place = () => {
      const top = nav.getBoundingClientRect().bottom
      float.style.top = `${top}px`
      // Read by the menu's own max-height.
      float.style.setProperty('--menu-top', `${top}px`)
    }
    place()
    if (focusInto.current) {
      focusInto.current = false
      float.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true })
    }
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open])

  useDismiss({
    open: open !== null,
    inside: [navRef, floatRef],
    onOutsidePress: () => intent.closeNow(),
    onEscape: () => {
      const active = document.activeElement
      const within = floatRef.current?.contains(active) || navRef.current?.contains(active)
      const was = current()
      intent.closeNow()
      // Only if focus was in the menu: Escape must not pull focus out of something else on the page.
      if (within) focusTrigger(was)
    },
  })

  /** Down steps from a word into its menu. Enter and Space are left alone: they press the word, which goes to its page. */
  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: MenuId) {
    if (event.key !== 'ArrowDown') return
    // Or the page behind would scroll.
    event.preventDefault()
    if (current() === id) {
      floatRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true })
      return
    }
    focusInto.current = true
    intent.openNow(id)
  }

  /** Tab runs through the menu and then on along the bar, as if the menu sat in the page after its name. */
  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const edge = event.shiftKey ? items[0] : items.at(-1)
    if (document.activeElement !== edge) return
    const was = current()
    intent.closeNow()
    focusTrigger(was)
    // Going back stops on the name. Going on is left to the browser, which now tabs from the name.
    if (event.shiftKey) event.preventDefault()
  }

  /** Focus that moves to another part of the page takes the menu with it. Focus that goes nowhere (a press on bare ground) does not. */
  function onFocusOut(next: EventTarget | null) {
    if (!(next instanceof Node)) return
    if (navRef.current?.contains(next) || floatRef.current?.contains(next)) return
    intent.closeNow()
  }

  /** Close because something was chosen. Focus that was in the menu goes to its word, not nowhere. */
  function closeAfterChoice() {
    const was = current()
    const within = floatRef.current?.contains(document.activeElement) ?? false
    intent.closeNow()
    if (within) focusTrigger(was)
  }

  function act(action: MenuAction) {
    // Something with no screen yet: the menu stays, and its badge is the answer.
    if (runMenuAction(action)) closeAfterChoice()
  }

  function pick(family: ModelFamily) {
    openModel(family)
    closeAfterChoice()
  }

  function onTriggerClick(id: MenuId) {
    const opens = touchOpens.current === id
    touchOpens.current = null
    if (opens) {
      intent.openNow(id)
      return
    }
    usePage.getState().goTo(id)
    intent.closeNow()
  }

  return (
    <div ref={navRef} className="flex items-center gap-1" onBlur={(event) => onFocusOut(event.relatedTarget)}>
      {MENU_ORDER.map((id) => (
        <NavWord
          key={id}
          id={triggerId(id)}
          page={id}
          label={MENUS[id].label}
          current={page === id}
          open={open === id}
          aria-expanded={open === id}
          aria-controls={open === id ? `${baseId}-menu` : undefined}
          onPointerEnter={(event) => {
            if (hovers(event)) intent.enter(id)
          }}
          onPointerLeave={(event) => {
            if (hovers(event)) intent.leave()
          }}
          onPointerDown={(event) => {
            touchOpens.current = !hovers(event) && current() !== id ? id : null
          }}
          onClick={() => onTriggerClick(id)}
          onFocus={(event) => {
            // Reached with the keyboard. Focus left by a click is dealt with by the click.
            if (!handingBack.current && event.target.matches(':focus-visible')) intent.openNow(id)
          }}
          onKeyDown={(event) => onTriggerKeyDown(event, id)}
        />
      ))}

      {open
        ? createPortal(
            <div
              ref={floatRef}
              id={`${baseId}-menu`}
              // Above everything else in the room (the applied-edits popover is at 70). The clear strip at its top is
              // part of it, so the pointer stays "on the menu" while crossing from the bar.
              className="fixed z-[80] transition-[opacity,translate] duration-150 ease-out motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0"
              style={{ left: MENU_LEFT, paddingTop: MENU_DROP }}
              onPointerEnter={(event) => {
                if (hovers(event)) intent.enter(open)
              }}
              onPointerLeave={(event) => {
                if (hovers(event)) intent.leave()
              }}
              onKeyDown={onMenuKeyDown}
              onBlur={(event) => onFocusOut(event.relatedTarget)}
            >
              <OpenMenu key={open} menu={MENUS[open]} labelledBy={triggerId(open)} onAct={act} onPick={pick} />
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

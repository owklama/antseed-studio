import { ArrowLeft } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { SHORTCUTS, SHORTCUT_GROUPS, shownBindings, type Shortcut } from '../chrome/shortcuts'
import { onShortcutTried } from '../chrome/tryShortcut'
import { useLive } from '../../live'
import { useStudio } from '../../studio/store'
import { edgeFade, useScrollEdges } from '../../ui/useScrollEdges'
import { KeyLegend, Keycap } from './Keycap'
import { BOARD_UNITS, RESTING, boardRows, keysOf, litBy, type Highlight, type Lit } from './keyboard'
import { QUIET_RIM, RIM_MASK, seed } from './rim'
import { usePlatformIsMac } from './usePlatformIsMac'

/** How long the keys of a shortcut that was pressed for real stay lit. */
const TRIED_MS = 1400

// The body of the drawn keyboard: a dark slab the keys sit in, lifted off the card behind it.
const CASE_FACE = 'linear-gradient(#1c1e21, #131416)'
const CASE_SHADOW = '0 30px 60px rgb(0 0 0 / 0.55)'
// A faint pool of the accent behind the keyboard, so the card is not a flat grey.
const CARD_GLOW = `radial-gradient(60% 46% at 50% 40%, ${seed(6)}, transparent)`

/**
 * The drawn keyboard. Everything in it is sized from its own width (`cqw`),
 * so it scales as one piece with the room it is given.
 */
function Keyboard({ lit, mac }: { lit: Lit; mac: boolean }) {
  return (
    <div className="w-full max-w-[46rem]" style={{ containerType: 'inline-size' }}>
      <div
        className="relative rounded-[2.2cqw] p-[1.3cqw]"
        style={{ backgroundImage: CASE_FACE, boxShadow: CASE_SHADOW }}
      >
        <span
          className="absolute inset-0 rounded-[inherit]"
          style={{ ...RIM_MASK, backgroundImage: QUIET_RIM, opacity: 0.6 }}
        />
        {boardRows(mac).map((row, index) => (
          <div key={index} className="relative" style={{ aspectRatio: `${BOARD_UNITS} / 1` }}>
            {row.map((key) => (
              <span
                key={key.id}
                className="absolute inset-y-0 flex p-[0.36cqw]"
                style={{ left: `${(key.x / BOARD_UNITS) * 100}%`, width: `${(key.width / BOARD_UNITS) * 100}%` }}
              >
                <Keycap
                  lit={lit.keys.includes(key.id)}
                  className="size-full rounded-[max(4px,0.9cqw)] text-[length:max(0.5625rem,1.5cqw)] leading-none"
                >
                  <KeyLegend id={key.id} name={key.legend} iconClass="size-[max(0.625rem,1.9cqw)]" />
                </Keycap>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

const ROW_KEY = 'h-7 min-w-7 rounded-[7px] px-2 text-xs leading-4'

interface ShortcutRowProps {
  shortcut: Shortcut
  mac: boolean
  /** Set when this row is the one lit, with the binding whose keys are. */
  lit: Lit | null
  onPoint: (highlight: Highlight) => void
  onFocus: (highlight: Highlight | null) => void
  rowRef: (element: HTMLDivElement | null) => void
}

function ShortcutRow({ shortcut, mac, lit, onPoint, onFocus, rowRef }: ShortcutRowProps) {
  const shown = shownBindings(shortcut, mac)
  const first: Highlight = { action: shortcut.action, binding: shown[0].index }
  return (
    <div
      ref={rowRef}
      // Focusable so the highlight can be moved from the keyboard as well as with the pointer.
      tabIndex={0}
      // The ring is drawn inside the row: outside it, the scrolling edge of the list would cut it.
      className={`-mx-3 flex min-h-11 items-center justify-between gap-4 rounded-[10px] px-3 py-2 -outline-offset-2 transition-colors duration-150 motion-reduce:transition-none ${
        lit ? 'bg-white/[0.07]' : ''
      }`}
      onPointerEnter={() => onPoint(first)}
      onFocus={() => onFocus(first)}
      onBlur={() => onFocus(null)}
    >
      <dt className="min-w-0 text-sm leading-5 font-medium tracking-[0.1px] text-paper">{shortcut.description}</dt>
      <dd className="flex shrink-0 items-center gap-2">
        {shown.map(({ binding, index }, place) => (
          <Fragment key={index}>
            {place > 0 ? <span className="text-xs leading-4 font-medium text-[#626262]">or</span> : null}
            {/* Pointing at one of two alternatives lights that one's keys on the drawing. */}
            <span className="flex items-center gap-1" onPointerEnter={() => onPoint({ action: shortcut.action, binding: index })}>
              {keysOf(binding, mac).map((key) => (
                <Keycap key={key.id} as="kbd" lit={lit?.binding === index} className={ROW_KEY}>
                  <KeyLegend id={key.id} name={key.name} iconClass="size-3.5" />
                </Keycap>
              ))}
            </span>
          </Fragment>
        ))}
      </dd>
    </div>
  )
}

/**
 * The keyboard shortcuts, taking over the stage like the walkthrough: a drawn
 * keyboard at the left, the list at the right. Pointing at a shortcut, or
 * moving focus to it, lights its keys on the drawing. So does pressing it:
 * while this page is up the room's keys are shown, not carried out.
 */
export function ShortcutsPage() {
  const setStageView = useStudio((s) => s.setStageView)
  const mac = usePlatformIsMac()
  // A real edit takes no painted area yet, so with a wallet connected the painting keys have nothing to do
  // and are left off the page.
  const live = useLive((s) => s.mode === 'live')
  const groups = SHORTCUT_GROUPS.filter((group) => !(live && group.id === 'painting'))
  const [pointed, setPointed] = useState<Highlight | null>(null)
  const [focused, setFocused] = useState<Highlight | null>(null)
  const [tried, setTried] = useState<Highlight | null>(null)
  const rows = useRef(new Map<string, HTMLDivElement>())
  // The list scrolls: an end with more behind it fades out.
  const listRef = useRef<HTMLDivElement>(null)
  const fade = edgeFade(useScrollEdges(listRef, 'y'), 'y')

  useEffect(
    () =>
      onShortcutTried(({ shortcut, binding }) => {
        // A key whose row is not on the page lights nothing.
        if (shortcut.group === 'painting' && useLive.getState().mode === 'live') return
        setTried({ action: shortcut.action, binding })
        // The row may be scrolled out of sight on a short window. No smooth scroll: it jumps, in any motion setting.
        rows.current.get(shortcut.action)?.scrollIntoView({ block: 'nearest' })
      }),
    [],
  )

  // Every press is a new highlight, so pressing again starts the wait again.
  useEffect(() => {
    if (!tried) return
    const timer = setTimeout(() => setTried(null), TRIED_MS)
    return () => clearTimeout(timer)
  }, [tried])

  // A real press wins for its moment; then the pointer, then focus, then the first shortcut.
  const lit = litBy(tried ?? pointed ?? focused ?? RESTING, mac)
  const litGroup = SHORTCUT_GROUPS.find((group) => group.id === lit.shortcut.group)

  return (
    // The outer box is only there to be measured: a box cannot lay itself out by its own width.
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-1 px-3 pt-3 pb-6 @min-[44rem]:grid-cols-[minmax(0,1fr)_clamp(21rem,42%,27rem)]">
        {/*
          Decoration: everything it shows is in the list. Below the width where
          its legends would be too small to read it is left out.
        */}
        <div
          aria-hidden="true"
          className="hidden min-h-0 flex-col items-center justify-center gap-[2.625rem] overflow-hidden rounded-[20px] border border-line-soft bg-well px-[6%] select-none @min-[44rem]:flex"
          style={{ backgroundImage: CARD_GLOW }}
        >
          <Keyboard lit={lit} mac={mac} />
          {/* Tall enough for a description that takes two lines, so the keyboard does not shift when one does. */}
          <div className="flex min-h-[5.25rem] max-w-[26rem] flex-col items-center gap-1 text-center">
            <p className="text-sm leading-5 font-medium tracking-[0.1px] text-[#828282]">{litGroup?.title}</p>
            <p className="font-display text-2xl leading-7 font-bold tracking-[-1.2px] text-paper uppercase">
              {lit.shortcut.description}
            </p>
          </div>
        </div>

        <div
          ref={listRef}
          className="scroll-none flex min-h-0 flex-col overflow-y-auto pr-3 pl-3 @min-[44rem]:pl-8"
          style={{ maskImage: fade, WebkitMaskImage: fade }}
        >
          {/* Auto margins centre the block and, unlike centring the column, leave it reachable if it has to scroll. */}
          <div className="my-auto flex flex-col items-start gap-[2.625rem] py-8">
            <div className="flex flex-col gap-3">
              <h1 className="font-display text-[2rem] leading-9 font-bold tracking-[-1.2px] text-paper uppercase">
                Keyboard shortcuts
              </h1>
              <p className="text-sm leading-5 font-medium tracking-[0.1px] text-[#828282]">
                Press one here to see its keys light up. Nothing happens to your video while this page is open.
              </p>
            </div>

            <div className="flex w-full flex-col gap-7" onPointerLeave={() => setPointed(null)}>
              {groups.map((group) => (
                <section key={group.id} aria-labelledby={`shortcuts-${group.id}`}>
                  <h2
                    id={`shortcuts-${group.id}`}
                    className="text-sm leading-5 font-medium tracking-[0.1px] text-[#828282]"
                  >
                    {group.title}
                  </h2>
                  {group.note ? (
                    <p className="text-sm leading-5 font-medium tracking-[0.1px] text-[#626262]">{group.note}</p>
                  ) : null}
                  <dl className="mt-2">
                    {SHORTCUTS.filter((shortcut) => shortcut.group === group.id).map((shortcut) => (
                      <ShortcutRow
                        key={shortcut.action}
                        shortcut={shortcut}
                        mac={mac}
                        lit={lit.shortcut.action === shortcut.action ? lit : null}
                        onPoint={setPointed}
                        onFocus={setFocused}
                        rowRef={(element) => {
                          if (element) rows.current.set(shortcut.action, element)
                          else rows.current.delete(shortcut.action)
                        }}
                      />
                    ))}
                  </dl>
                </section>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setStageView('edit')}
              className="inline-flex h-10 items-center rounded-[10px] bg-seed px-4 text-sm leading-4 font-medium text-on-seed transition-colors hover:bg-seed-bright"
            >
              <ArrowLeft size={20} aria-hidden="true" />
              <span className="px-1.5">Back to editing</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

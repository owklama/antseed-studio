import { ChevronDown, ChevronUp } from 'lucide-react'
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useReducedMotion } from '../viewer/useReducedMotion'
import { brandFor } from '../../assets/brands/brands'
import { BrandMark } from '../../assets/brands/BrandMark'
import { Badge } from './Badge'
import { stepIndex } from './menuLayout'
import { VISIBLE_ROWS, badgeOf, type MenuAction, type MenuTile, type TopMenu } from './menus'
import type { ModelFamily } from '../../network/modelFamilies'

/** A picture tile with its name under it. Its loop plays only while it is pointed at or focused. */
function Tile({ tile, onAct }: { tile: MenuTile; onAct: (action: MenuAction) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const reducedMotion = useReducedMotion()
  const soon = tile.action.type === 'soon'

  function play() {
    if (reducedMotion) return
    // Starting playback can be refused; the poster stays, which is fine.
    videoRef.current?.play().catch(() => {})
  }
  function rest() {
    const video = videoRef.current
    if (!video) return
    video.pause()
    // Loading again puts the poster back; nothing is fetched until the next play.
    video.load()
  }

  const picture = 'size-full object-cover transition-[filter] duration-150 group-hover:brightness-110 group-focus-visible:brightness-110 motion-reduce:transition-none'

  return (
    <button
      type="button"
      // Not `disabled`: the item stays reachable, so its badge can be read as the reason nothing happens.
      aria-disabled={soon || undefined}
      className={`group flex flex-col items-center gap-2 rounded-ctl outline-offset-4 ${soon ? 'cursor-default' : ''}`}
      onClick={() => onAct(tile.action)}
      onPointerEnter={play}
      onPointerLeave={rest}
      onFocus={play}
      onBlur={rest}
    >
      <span className="block aspect-[176/100] w-full overflow-hidden rounded-ctl border border-white/10 bg-raised">
        {tile.loopUrl ? (
          <video
            ref={videoRef}
            src={tile.loopUrl}
            poster={tile.posterUrl}
            muted
            loop
            playsInline
            preload="none"
            tabIndex={-1}
            aria-hidden="true"
            className={picture}
          />
        ) : (
          <img src={tile.posterUrl} alt="" draggable={false} className={picture} />
        )}
      </span>
      <span className="flex items-center gap-2 text-base leading-5 font-medium text-white">
        {tile.label}
        {soon ? <Badge kind="soon" /> : null}
      </span>
    </button>
  )
}

const ROW =
  'group flex h-[34px] w-full items-center gap-3 rounded-[10px] px-3 text-left text-base font-medium text-white -outline-offset-2 transition-colors hover:bg-white/8 focus-visible:bg-white/8 motion-reduce:transition-none'
// The icon takes the accent with its row.
const ROW_ICON = 'shrink-0 text-[#9a9a9a] transition-colors group-hover:text-seed group-focus-visible:text-seed'

/** A maker's mark where we hold one, and otherwise a monogram of our own. Grey at rest and the accent with its row, like the icons. */
function ModelMark({ family, active }: { family: ModelFamily; active: boolean }) {
  const brand = brandFor(family.name)
  const ink = active ? 'text-seed' : 'text-[#9a9a9a] group-hover:text-seed group-focus-visible:text-seed'
  if (brand) return <BrandMark brand={brand} className={`size-5 transition-colors motion-reduce:transition-none ${ink}`} />
  return (
    <span
      className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-[0.5625rem] leading-none font-semibold transition-colors motion-reduce:transition-none ${ink} ${
        active ? 'border-seed/40' : 'border-white/15 group-hover:border-seed/40 group-focus-visible:border-seed/40'
      }`}
      aria-hidden="true"
    >
      {family.monogram}
    </span>
  )
}

interface ColumnProps {
  heading: string
  /** How many rows there are in all, to know whether "More" is needed. */
  count: number
  expanded: boolean
  onToggle: () => void
  children: ReactNode
}

/** A headed list of rows that shows its first few and keeps the rest under "More". */
function Column({ heading, count, expanded, onToggle, children }: ColumnProps) {
  const listId = useId()
  const headingId = useId()

  /** Up and down move through the column's rows and its "More". */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button')]
    const at = items.findIndex((item) => item === document.activeElement)
    const next = stepIndex(at, items.length, event.key === 'ArrowDown' ? 1 : -1)
    // Handled even at the ends, so the page behind does not scroll or step the video.
    event.preventDefault()
    items[next]?.focus()
  }

  return (
    <div onKeyDown={onKeyDown}>
      <h3 id={headingId} className="px-2.5 text-sm leading-5 font-medium text-[#828282]">
        {heading}
      </h3>
      <ul id={listId} aria-labelledby={headingId} className="mt-2">
        {children}
      </ul>
      {count > VISIBLE_ROWS ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          className="flex h-[34px] items-center gap-1.5 rounded-[10px] px-2.5 text-sm font-medium text-[#828282] -outline-offset-2 transition-colors hover:text-white"
          onClick={onToggle}
        >
          {expanded ? 'Less' : 'More'}
          {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  )
}

export interface MenuPanelProps {
  menu: TopMenu
  /** Id of the top bar button that opens this menu, which names it. */
  labelledBy: string
  expanded: { features: boolean; models: boolean }
  onToggle: (column: 'features' | 'models') => void
  /** Name of the model family whose card is showing, or null. */
  activeModel: string | null
  /** Id the card will have, for the active row to point at. */
  cardId: string
  /** A model row was pointed at or focused (its name), or the pointer moved to a part with no card (null). */
  onModel: (name: string | null) => void
  onAct: (action: MenuAction) => void
  /** A model row was pressed. */
  onPick: (family: ModelFamily) => void
}

/**
 * What is inside a top bar menu: a row of picture tiles, then Features and
 * Models side by side. A region of ordinary buttons, read in that order, and
 * not a menu in the ARIA sense: Tab moves through it like any other part of
 * the page.
 */
export function MenuPanel({
  menu,
  labelledBy,
  expanded,
  onToggle,
  activeModel,
  cardId,
  onModel,
  onAct,
  onPick,
}: MenuPanelProps) {
  const features = expanded.features ? menu.features : menu.features.slice(0, VISIBLE_ROWS)
  const models = expanded.models ? menu.models : menu.models.slice(0, VISIBLE_ROWS)

  return (
    <div role="region" aria-labelledby={labelledBy} className="p-4">
      <div className="grid grid-cols-4 gap-4" onPointerEnter={() => onModel(null)}>
        {menu.tiles.map((tile) => (
          <Tile key={tile.id} tile={tile} onAct={onAct} />
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-white/8 pt-5">
        <div onPointerEnter={() => onModel(null)}>
          <Column
            heading="Features"
            count={menu.features.length}
            expanded={expanded.features}
            onToggle={() => onToggle('features')}
          >
            {features.map((feature) => {
              const badge = badgeOf(feature)
              const soon = feature.action.type === 'soon'
              return (
                <li key={feature.id}>
                  <button
                    type="button"
                    aria-disabled={soon || undefined}
                    className={`${ROW} ${soon ? 'cursor-default' : ''}`}
                    onClick={() => onAct(feature.action)}
                  >
                    <feature.icon size={20} className={ROW_ICON} aria-hidden="true" />
                    <span className="truncate">{feature.label}</span>
                    {badge ? <Badge kind={badge} /> : null}
                  </button>
                </li>
              )
            })}
          </Column>
        </div>

        <Column heading="Models" count={menu.models.length} expanded={expanded.models} onToggle={() => onToggle('models')}>
          {models.map((family) => {
            const active = family.name === activeModel
            return (
              <li key={family.name}>
                {/* Pointing at the row brings up its card; pressing it opens the page that uses the model. */}
                <button
                  type="button"
                  data-model={family.name}
                  aria-describedby={active ? cardId : undefined}
                  className={`${ROW} ${active ? 'bg-white/8' : ''}`}
                  onPointerEnter={() => onModel(family.name)}
                  onFocus={() => onModel(family.name)}
                  onClick={() => onPick(family)}
                >
                  <ModelMark family={family} active={active} />
                  <span className="truncate">{family.name}</span>
                </button>
              </li>
            )
          })}
        </Column>
      </div>
    </div>
  )
}

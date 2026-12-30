import { ChevronLeft, ChevronRight, Cpu, Info } from 'lucide-react'
import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import type { EditKind } from '../../studio/types'
import { ClipLoop } from './ClipLoop'
import { FloatingMenu, type MenuOption } from './FloatingMenu'
import { CHIP_LOOK, Chip } from '../../ui/Chip'

interface HeaderGroupProps {
  kind: EditKind
  /** The tool's name, set large on the picture. */
  title: string
  /** One line under the title. */
  line: string
  /** The person's own frame, shown only if the tool's sample clip cannot be loaded. */
  frame: string | null
  /** The chip that leads back out: its short visible word and its full name for screen readers. */
  back: { text: string; label: string; onPress: () => void }
  /** Sits opposite the back chip, for a status. */
  status?: ReactNode
  /** The rows under the picture: the model, a note. */
  children?: ReactNode
}

/**
 * The group at the top of the composer and of the edit details: the tool's
 * sample clip with its name on it, and under it the model that does the work.
 */
export function HeaderGroup({ kind, title, line, frame, back, status, children }: HeaderGroupProps) {
  return (
    <header className="flex shrink-0 flex-col gap-1 rounded-[20px] bg-well p-1">
      <div className="relative h-[130px] overflow-hidden rounded-ctl border border-white/5 bg-raised">
        <ClipLoop
          key={kind}
          kind={kind}
          playing
          fallback={frame ? <img src={frame} alt="" className="absolute inset-0 size-full object-cover" /> : null}
        />
        {/* Footage can be any brightness; the fade keeps the words readable over all of it. */}
        <div className="absolute inset-x-0 bottom-0 h-3/4 bg-linear-to-t from-black/90 via-black/55 to-transparent" />

        <button
          type="button"
          aria-label={back.label}
          onClick={back.onPress}
          className={`absolute top-2 left-2 gap-0.5 pr-2 pl-1 transition-colors hover:bg-white/10 ${CHIP_LOOK}`}
        >
          <ChevronLeft size={14} aria-hidden />
          {back.text}
        </button>
        {status ? <div className="absolute top-2 right-2">{status}</div> : null}

        <div className="absolute inset-x-[9px] bottom-[9px]">
          <h2 className="truncate font-display text-[1.25rem] leading-7 font-bold tracking-[-0.01em] text-seed uppercase">
            {title}
          </h2>
          <p className="truncate text-xs leading-4 text-ink/85 [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]" title={line}>
            {line}
          </p>
        </div>
      </div>
      {children}
    </header>
  )
}

interface StatusChipProps {
  tone?: 'ink' | 'danger'
  /** Tell screen readers when the words change, for a status that moves on by itself. */
  live?: boolean
  children: ReactNode
}

/** A status on the picture, sized to match the back chip. */
export function StatusChip({ tone = 'ink', live = false, children }: StatusChipProps) {
  return (
    <Chip tone={tone} live={live}>
      {children}
    </Chip>
  )
}

const MODEL_ROW = 'flex h-16 w-full items-center gap-4 rounded-card p-3 text-left'

function ModelFace({ name, seller }: { name: string; seller?: string }) {
  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-white/8">
        <Cpu size={18} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        {/* The seller is who is paid, so it is named with the model wherever the model can be bought. */}
        <span className="block truncate text-xs leading-4 text-ink/50">{seller ? `Model from ${seller}` : 'Model'}</span>
        <span className="block truncate text-base leading-5 font-medium">{name}</span>
      </span>
    </>
  )
}

interface ModelRowProps {
  /** The name of the model in use. */
  name: string
  /** The seller offering it. Left out where the seller is told elsewhere, or there is none. */
  seller?: string
  /**
   * Given, with more than one offer to choose from, the row opens a menu of
   * them. Left out, or with a single offer, the row only says which model it is.
   */
  choice?: {
    options: readonly MenuOption[]
    selectedId: string
    onSelect: (id: string) => void
  }
}

/** The model that does the work: a row in the header group, and the way to change it when there is a choice. */
export function ModelRow({ name, seller, choice }: ModelRowProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) ref.current?.focus()
  }, [])

  if (!choice || choice.options.length < 2) {
    return (
      <div className={MODEL_ROW}>
        <ModelFace name={name} seller={seller} />
      </div>
    )
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowRight')) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={`${MODEL_ROW} transition-colors hover:bg-white/5 ${open ? 'bg-white/5' : ''}`}
      >
        <ModelFace name={name} seller={seller} />
        <ChevronRight size={16} className="shrink-0 text-ink/50" aria-hidden />
      </button>
      <FloatingMenu
        id={menuId}
        open={open}
        anchorRef={ref}
        onClose={close}
        title="Model"
        wide
        value={choice.selectedId}
        options={choice.options.map((option) => ({ ...option, icon: <Cpu size={16} aria-hidden /> }))}
        onChoose={(id) => {
          choice.onSelect(id)
          close(true)
        }}
      />
    </>
  )
}

/** A short caution under the model, when the tool has one. */
export function NoteRow({ children }: { children: ReactNode }) {
  return (
    <p className="flex min-h-8 items-center justify-center gap-1.5 px-3 pb-1 text-center text-xs leading-4 text-ink/50">
      <Info size={14} className="shrink-0" aria-hidden />
      {children}
    </p>
  )
}

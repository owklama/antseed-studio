import { Plus, Repeat2, X } from 'lucide-react'
import type { Frame } from '../../create'
import { Tip } from '../../ui/Tip'
import { FrameSlot } from './FrameSlot'
import { useFileDrop } from '../../ui/useFileDrop'

/** What a picture in the card is used as. */
export type MediaRole = 'firstFrame' | 'lastFrame' | 'reference'
/** The same, short enough for the tag on a small picture. */
const ROLE_TAG: Record<MediaRole, string> = { firstFrame: 'First', lastFrame: 'Last', reference: 'Ref' }
const ROLE_LABEL: Record<MediaRole, string> = { firstFrame: 'First frame', lastFrame: 'Last frame', reference: 'Reference' }

export interface MediaItem {
  role: MediaRole
  /** Its place among the references. 0 for a frame. */
  index: number
  frame: Frame
  /** The use it can be moved to next. Null: this is the only one open to it. */
  next: MediaRole | null
}

interface ReferenceSlotProps {
  items: readonly MediaItem[]
  /** The uses the model has a place for, said under the name while the card is empty. Frames alone: the card is called "Frames". */
  roles: readonly MediaRole[]
  /** Another picture can be added. */
  open: boolean
  /** The model cannot run without a picture. */
  required: boolean
  /** Opens the library to pick from. */
  onBrowse: () => void
  /** A picture dropped on the card. */
  onFile: (file: File) => void
  onRemove: (item: MediaItem) => void
  /** Use the picture as something else. */
  onMove: (item: MediaItem, to: MediaRole) => void
}

/**
 * Every picture the video works from, in one card: the frame it starts on,
 * the frame it ends on, and the pictures that only guide it. Empty, it is one
 * dashed card; with pictures it is a row of them, each saying what it is used
 * as, with a press to use it as something else.
 */
export function ReferenceSlot({ items, roles, open, required, onBrowse, onFile, onRemove, onMove }: ReferenceSlotProps) {
  // With pictures in it the card still takes a dropped one, while there is a use left for it.
  const { dragging: over, handlers: drop } = useFileDrop((files) => onFile(files[0]), { disabled: !open })
  // Named for what it holds: only a model that takes reference pictures has "References".
  const title = roles.includes('reference') || items.some((item) => item.role === 'reference') ? 'References' : 'Frames'
  if (items.length === 0) {
    return <FrameSlot label={title} hint={required ? 'Needed by this model' : roles.map((role) => ROLE_LABEL[role]).join(' · ')} frame={null} onBrowse={onBrowse} onFile={onFile} onClear={() => {}} />
  }
  return (
    <section aria-label={title} {...drop} className={`rounded-[20px] bg-[#1c1e21] p-3 transition-shadow ${over ? 'ring-2 ring-seed/60' : ''}`}>
      <p className="px-1 text-sm leading-5 font-medium text-ink">{title}</p>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {items.map((item) => {
          const label = ROLE_LABEL[item.role]
          const name = item.role === 'reference' ? `Reference ${item.index + 1}` : label
          const next = item.next
          return (
            <li key={`${item.role}-${item.index}`} className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-raised">
              <img src={item.frame.dataUrl} alt={`${name}: ${item.frame.name}`} className="absolute inset-0 size-full object-cover" />
              <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/85 to-transparent" />
              {next ? (
                <Tip label={`Use as ${ROLE_LABEL[next].toLowerCase()}`}>
                <button
                  type="button"
                  aria-label={`${name}. Use as ${ROLE_LABEL[next].toLowerCase()}`}
                  onClick={() => onMove(item, next)}
                  className="absolute inset-x-1 bottom-1 flex h-5 items-center justify-center gap-1 rounded-md bg-white/12 px-1 text-2xs leading-4 font-medium text-ink backdrop-blur transition-colors hover:bg-white/25"
                >
                  <span className="truncate">{ROLE_TAG[item.role]}</span>
                  <Repeat2 size={11} className="shrink-0" aria-hidden="true" />
                </button>
                </Tip>
              ) : (
                <p className="absolute inset-x-1 bottom-1 truncate text-center text-2xs leading-5 font-medium text-ink">{ROLE_TAG[item.role]}</p>
              )}
              <Tip label="Remove">
              <button
                type="button"
                aria-label={`Remove ${name.toLowerCase()}`}
                onClick={() => onRemove(item)}
                className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-black/65 text-ink backdrop-blur transition-colors hover:bg-black/85"
              >
                <X size={12} aria-hidden="true" />
              </button>
              </Tip>
            </li>
          )
        })}
        {open ? (
          <li>
            <Tip label="Add a picture">
            <button
              type="button"
              aria-label="Add a picture"
              onClick={onBrowse}
              className="flex aspect-square w-full items-center justify-center rounded-xl border border-dashed border-white/15 text-ink-2 transition-colors hover:border-white/30 hover:bg-white/5 hover:text-ink"
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            </Tip>
          </li>
        ) : null}
      </ul>
    </section>
  )
}

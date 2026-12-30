import {
  Box,
  Building2,
  Image,
  Lamp,
  MapPin,
  Mountain,
  Palette,
  Plus,
  ScanFace,
  Shirt,
  Sun,
  Sunset,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useId, type ChangeEvent } from 'react'
import type { EditKind, ReferenceImage } from '../../studio/types'
import { IconButton } from '../../ui/Button'
import type { References } from './useReferences'
import { useFileDrop } from '../../ui/useFileDrop'

/** Three small pictures of what a tool's reference can be: a person, a place, a light. */
const TRIOS: Partial<Record<EditKind, [LucideIcon, LucideIcon, LucideIcon]>> = {
  'swap-person': [UserRound, ScanFace, Shirt],
  location: [MapPin, Mountain, Building2],
  relight: [Sun, Lamp, Sunset],
}
const DEFAULT_TRIO: [LucideIcon, LucideIcon, LucideIcon] = [Image, Palette, Box]

/** The zone and the add tile both wear the focus ring of the hidden file input they stand for. */
const INPUT_RING =
  'group-has-[input:focus-visible]/zone:outline-2 group-has-[input:focus-visible]/zone:outline-offset-2 group-has-[input:focus-visible]/zone:outline-seed'

interface ReferenceZoneProps {
  kind: EditKind
  /** What to add, as the zone's title: "Add photo of the new person". */
  title: string
  /** How many, and whether it is needed, under the title. */
  line: string
  references: References
  /** Shorter, for a tool where the pictures are a side matter. */
  compact?: boolean
}

/**
 * Where pictures are given to an edit. Empty, it is one large zone that takes
 * a click, the keyboard, or files dropped on it. With pictures it becomes a
 * row of thumbnails, each removable, with a tile to add more while there is room.
 */
export function ReferenceZone({ kind, title, line, references, compact = false }: ReferenceZoneProps) {
  const { images, error, add, remove, max } = references
  const inputId = useId()
  const full = images.length >= max
  const [First, Second, Third] = TRIOS[kind] ?? DEFAULT_TRIO

  function onPicked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    // Clear the field so choosing the same file again still fires a change.
    event.target.value = ''
    add(files)
  }

  // Files can be dropped anywhere on the card, whether or not it has pictures yet.
  const { dragging, handlers: drop } = useFileDrop(add)

  return (
    <div
      {...drop}
      // `relative` keeps the hidden input inside the column's scroll area.
      className="group/zone relative rounded-ctl bg-white/5 p-1"
    >
      {/* The real input stays in the page for the keyboard and screen readers. A single-picture zone keeps it when full, to swap the picture. */}
      <input
        id={inputId}
        type="file"
        accept="image/*"
        multiple={max > 1}
        disabled={full && max > 1}
        aria-label={title}
        onChange={onPicked}
        className="sr-only"
      />

      {images.length === 0 ? (
        <label
          htmlFor={inputId}
          className={`flex cursor-pointer items-center justify-center rounded-strip border border-dashed transition-colors ${INPUT_RING} ${
            compact ? 'min-h-[4.5rem] gap-3 px-3 py-3 text-left' : 'min-h-40 flex-col gap-3 p-4 text-center'
          } ${dragging ? 'border-ink/50 bg-white/8' : 'border-white/10 hover:bg-white/5'}`}
        >
          <span className="flex shrink-0 items-center" aria-hidden>
            <Disc Icon={First} />
            <Disc Icon={Second} className="-ml-2.5" />
            <Disc Icon={Third} className="-ml-2.5" />
          </span>
          <span className={compact ? 'min-w-0' : ''}>
            <span className="block text-sm leading-4 font-semibold">{title}</span>
            <span className="mt-1 block text-xs leading-4 text-ink/50">{line}</span>
          </span>
        </label>
      ) : (
        <ul className={`grid grid-cols-4 gap-1 rounded-strip ${dragging ? 'bg-white/8' : ''}`}>
          {images.map((image, index) => (
            <Thumbnail key={`${index}-${image.name}`} image={image} onRemove={() => remove(index)} />
          ))}
          {!full || max === 1 ? (
            <li>
              <label
                htmlFor={inputId}
                title={max === 1 ? 'Choose another image' : 'Add an image'}
                className={`flex aspect-square cursor-pointer items-center justify-center rounded-strip border border-dashed border-white/10 text-ink/50 transition-colors hover:bg-white/5 hover:text-ink ${INPUT_RING}`}
              >
                <Plus size={18} aria-hidden />
                <span className="sr-only">{max === 1 ? 'Choose another image' : 'Add an image'}</span>
              </label>
            </li>
          ) : null}
        </ul>
      )}

      {error ? (
        <p role="alert" className="px-2 pt-2 pb-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function Disc({ Icon, className = '' }: { Icon: LucideIcon; className?: string }) {
  return (
    // The edge is the card's own colour, so each disc looks cut out of the one under it.
    <span className={`flex size-9 items-center justify-center rounded-full border-2 border-card-low bg-raised ${className}`}>
      <Icon size={16} />
    </span>
  )
}

/** One picture given to the edit, square, with a button to take it away again. */
function Thumbnail({ image, onRemove }: { image: ReferenceImage; onRemove: () => void }) {
  return (
    <li className="group relative aspect-square overflow-hidden rounded-strip bg-raised">
      <img src={image.url} alt={image.name} title={image.name} className="size-full object-cover" />
      {/* Out of the way until the picture is pointed at or the button has focus. Always there where nothing can hover. */}
      <IconButton
        label={`Remove ${image.name}`}
        size="sm"
        shape="round"
        onClick={onRemove}
        className="absolute top-1 right-1 size-6! bg-black/70! text-ink! opacity-0 group-hover:opacity-100 hover:bg-black/90! focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <X size={12} aria-hidden />
      </IconButton>
    </li>
  )
}

/** The pictures of an edit that is already placed: the same thumbnails, without the controls. */
export function ReferenceList({ images, label }: { images: readonly ReferenceImage[]; label: string }) {
  return (
    <div className="rounded-ctl bg-white/5 p-1">
      <p className="px-2 pt-1.5 pb-2 text-xs leading-4 font-medium text-ink/50">{label}</p>
      <ul className="grid grid-cols-4 gap-1">
        {images.map((image, index) => (
          <li key={`${index}-${image.name}`} className="aspect-square overflow-hidden rounded-strip bg-raised">
            <img src={image.url} alt={image.name} title={image.name} className="size-full object-cover" />
          </li>
        ))}
      </ul>
    </div>
  )
}

import { AudioLines, Film, X } from 'lucide-react'
import { Tip } from '../../ui/Tip'
import { useId } from 'react'
import { useFileDrop } from '../../ui/useFileDrop'

const ACCEPT = {
  video: 'video/mp4,video/quicktime,.mp4,.m4v,.mov',
  sound: 'audio/mpeg,audio/wav,audio/x-wav,.mp3,.wav',
}

interface ClipSlotProps {
  /** What the file is: decides the icon and which files the browser offers. */
  kind: 'video' | 'sound'
  /** "Video to edit". */
  label: string
  /** The badge while empty: "Required", "Optional". */
  badge: string
  /** One quiet line under the label while empty: what kind of file to give. */
  line: string
  /** What is in the slot: its name, its length in whole seconds, and a still for a video that has one. */
  held: { name: string; seconds: number; poster?: string | null } | null
  /** One quiet line under the name once filled: "Sent without its sound". */
  note?: string
  /** Opens the library to pick from. With it, a press on the empty slot asks there; a dropped file is still taken here. */
  onBrowse?: () => void
  onFile: (file: File) => void
  onClear: () => void
}

/** One video or sound file a model works on: press or drop to add it, and remove it again. Built like the frame slot beside it. */
export function ClipSlot({ kind, label, badge, line, held, note, onBrowse, onFile, onClear }: ClipSlotProps) {
  const inputId = useId()
  const { dragging: over, handlers: drop } = useFileDrop((files) => onFile(files[0]))
  const Icon = kind === 'video' ? Film : AudioLines

  if (held) {
    return (
      <div className="group relative h-40 shrink-0 overflow-hidden rounded-[20px] border border-white/10 bg-raised">
        {held.poster ? (
          <img src={held.poster} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-ink-3">
            <Icon size={28} aria-hidden />
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/80 to-transparent" />
        <span className="tnum absolute top-1.5 left-1.5 rounded-md bg-black/60 px-1.5 text-2xs leading-5 text-ink backdrop-blur">{held.seconds} s</span>
        <div className="absolute inset-x-2 bottom-1.5">
          <p className="truncate text-xs leading-4 font-medium" title={held.name}>
            {label}: {held.name}
          </p>
          {note ? <p className="truncate text-2xs leading-4 text-ink/70">{note}</p> : null}
        </div>
        <Tip label="Remove">
        <button
          type="button"
          aria-label={`Remove ${label.toLowerCase()}`}
          onClick={onClear}
          className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-black/60 text-ink backdrop-blur transition-colors hover:bg-black/80"
        >
          <X size={14} aria-hidden />
        </button>
        </Tip>
      </div>
    )
  }

  return (
    <label
      htmlFor={inputId}
      {...drop}
      onClick={(event) => {
        if (!onBrowse) return
        event.preventDefault()
        onBrowse()
      }}
      className={`group/slot relative flex h-40 shrink-0 cursor-pointer flex-col items-center justify-center rounded-[20px] bg-[#1c1e21] p-1.5 text-center transition-colors hover:bg-[#222427] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-seed ${over ? 'bg-[#222427]' : ''}`}
    >
      <span className="relative flex size-full flex-col items-center justify-center px-1 pt-5">
        <svg aria-hidden="true" className={`pointer-events-none absolute inset-0 size-full overflow-visible transition-colors ${over ? 'text-seed' : 'text-white/14 group-hover/slot:text-white/30'}`}>
          <rect x="0.5" y="0.5" width="100%" height="100%" rx="16" fill="none" stroke="currentColor" strokeDasharray="7 6" style={{ width: 'calc(100% - 1px)', height: 'calc(100% - 1px)' }} />
        </svg>
        <span className="absolute top-1.5 right-1.5 rounded-md bg-white/6 px-1.5 text-2xs leading-5 text-ink-3">{badge}</span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-linear-to-b from-white/18 to-white/4 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_4px_12px_rgb(0_0_0/0.35)] transition-transform duration-200 group-hover/slot:scale-105">
          <Icon size={18} aria-hidden />
        </span>
        <span className="mt-2.5 text-[0.9375rem] leading-5 font-medium text-ink">{label}</span>
        <span className="max-w-full truncate text-xs leading-5 text-ink-3">{line}</span>
      </span>
      <input
        id={inputId}
        type="file"
        accept={ACCEPT[kind]}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onFile(file)
          // The same file can be chosen again after it was removed.
          event.target.value = ''
        }}
      />
    </label>
  )
}

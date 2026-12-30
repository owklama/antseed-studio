import { ArrowRightFromLine, ArrowRightToLine, ImageIcon, ImagePlus, X } from 'lucide-react'
import { Tip } from '../../ui/Tip'
import { useId, useRef } from 'react'
import type { Frame } from '../../create'
import { useFileDrop } from '../../ui/useFileDrop'

interface FrameSlotProps {
  /** "First frame". */
  label: string
  /** One quiet line under the label while empty: "Optional", "Needed by this model". */
  hint: string
  frame: Frame | null
  disabled?: boolean
  /** A small square beside the prompt, its words kept for the tooltip and for screen readers. */
  compact?: boolean
  /** Opens the library to pick from. With it, a press on the empty slot asks there; a dropped file is still taken here. */
  onBrowse?: () => void
  onFile: (file: File) => void
  onClear: () => void
}

/** One picture the video starts from or ends on: press or drop to add it, and remove it again. */
export function FrameSlot({ label, hint, frame, disabled = false, compact = false, onBrowse, onFile, onClear }: FrameSlotProps) {
  const input = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const { dragging: over, handlers: drop } = useFileDrop((files) => onFile(files[0]), { disabled })

  // A short hint is the badge; a longer one is what to do, and takes the line under the name.
  const short = hint.length <= 10
  const badge = short ? hint : /needed/i.test(hint) ? 'Required' : 'Optional'
  const line = short || /needed/i.test(hint) ? 'Image' : hint
  const Icon = /reference/i.test(label) ? ImageIcon : /last|end/i.test(label) ? ArrowRightToLine : ArrowRightFromLine

  if (frame) {
    return (
      <div title={compact ? label : undefined} className={`group relative shrink-0 overflow-hidden border border-white/10 bg-raised ${compact ? 'size-14 rounded-[10px]' : 'h-40 rounded-[20px]'}`}>
        <img src={frame.dataUrl} alt={`${label}: ${frame.name}`} className="absolute inset-0 size-full object-cover" />
        {compact ? null : (
          <>
            <div className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/80 to-transparent" />
            <p className="absolute inset-x-2 bottom-1.5 truncate text-xs leading-4 font-medium">{label}</p>
          </>
        )}
        <Tip label="Remove">
        <button
          type="button"
          aria-label={`Remove ${label.toLowerCase()}`}
          onClick={onClear}
          className={`absolute flex items-center justify-center rounded-full bg-black/60 text-ink backdrop-blur transition-colors hover:bg-black/80 ${compact ? 'top-0.5 right-0.5 size-5' : 'top-1.5 right-1.5 size-6'}`}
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
        if (!onBrowse || disabled) return
        event.preventDefault()
        onBrowse()
      }}
      title={compact ? `${label}: ${hint}` : undefined}
      className={`group/slot relative flex shrink-0 flex-col items-center justify-center text-center transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-seed ${
        compact
          ? `size-14 gap-1 rounded-[10px] border border-dashed ${disabled ? 'border-white/8 text-ink-3' : `cursor-pointer text-ink-2 hover:border-white/30 hover:bg-white/5 ${over ? 'border-seed bg-white/5' : 'border-white/15'}`}`
          : `h-40 rounded-[20px] bg-[#1c1e21] p-1.5 ${disabled ? 'text-ink-3' : `cursor-pointer hover:bg-[#222427] ${over ? 'bg-[#222427]' : ''}`}`
      }`}
    >
      {compact ? (
        <>
          <ImagePlus size={18} aria-hidden />
          <span className="text-2xs leading-3 font-medium">{label.split(' ')[0]}</span>
          <span className="sr-only">
            {label}: {hint}
          </span>
        </>
      ) : (
        // The dashed line sits inside the card, a little in from its edge. It is drawn, not a CSS border, for long even dashes.
        <span className="relative flex size-full flex-col items-center justify-center px-1 pt-5">
          <svg aria-hidden="true" className={`pointer-events-none absolute inset-0 size-full overflow-visible transition-colors ${over ? 'text-seed' : 'text-white/14 group-hover/slot:text-white/30'}`}>
            <rect x="0.5" y="0.5" width="100%" height="100%" rx="16" fill="none" stroke="currentColor" strokeDasharray="7 6" style={{ width: 'calc(100% - 1px)', height: 'calc(100% - 1px)' }} />
          </svg>
          <span className="absolute top-1.5 right-1.5 rounded-md bg-white/6 px-1.5 text-2xs leading-5 text-ink-3">{badge}</span>
          <span
            className={`flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-linear-to-b from-white/18 to-white/4 shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_4px_12px_rgb(0_0_0/0.35)] transition-transform duration-200 group-hover/slot:scale-105 ${disabled ? 'opacity-40' : 'text-ink'}`}
          >
            <Icon size={18} aria-hidden />
          </span>
          <span className={`mt-2.5 text-[0.9375rem] leading-5 font-medium ${disabled ? '' : 'text-ink'}`}>{label}</span>
          <span className="max-w-full truncate text-xs leading-5 text-ink-3">{line}</span>
        </span>
      )}
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled}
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

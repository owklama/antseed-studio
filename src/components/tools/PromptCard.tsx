import { useId } from 'react'
import { Switch } from '../../ui/Switch'

/** Focus is shown quietly, as in the reference: no ring, the card a step lighter, and the caret in the accent. */
const RING = 'transition-colors has-[textarea:focus]:bg-white/8'

const BOX = 'block w-full resize-none bg-transparent px-3 text-sm leading-5 caret-seed outline-none placeholder:text-ink-3'

interface PromptCardProps {
  /** What the box is for, in a few words. Shown beside the switch, or read out when there is none. */
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  /**
   * For a prompt the tool can run without: a switch that opens the box. Left
   * out, the box is always there.
   */
  toggle?: { on: boolean; onChange: (on: boolean) => void }
  rows?: number
}

/**
 * Where the change is described. A tool that needs words always shows the
 * box. A tool that can run without them shows a switch, and the box opens
 * under it: what is typed is only sent while the switch is on.
 */
export function PromptCard({ label, value, onChange, placeholder, toggle, rows = 6 }: PromptCardProps) {
  const ids = useId()
  const labelId = `${ids}-label`
  const boxId = `${ids}-box`

  if (!toggle) {
    return (
      <div className={`rounded-ctl bg-white/5 pt-2.5 pb-2 ${RING}`}>
        <label htmlFor={boxId} className="block px-3 pb-1.5 text-sm leading-5 font-medium tracking-[0.1px]">
          Prompt<span className="sr-only">: {label}</span>
        </label>
        <textarea
          id={boxId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={rows}
          className={BOX}
        />
      </div>
    )
  }

  return (
    <div className={`rounded-ctl bg-white/5 ${RING}`}>
      <div className="flex h-10 items-center justify-between gap-3 pr-2.5 pl-3">
        <span id={labelId} className="text-sm leading-5 font-medium tracking-[0.1px]">
          {label}
        </span>
        <Switch checked={toggle.on} onChange={toggle.onChange} aria-labelledby={labelId} aria-controls={toggle.on ? boxId : undefined} />
      </div>
      {toggle.on ? (
        <textarea
          id={boxId}
          aria-labelledby={labelId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={rows}
          // The box exists only after the switch was pressed, so the typing can start at once.
          autoFocus
          className={`${BOX} pb-2`}
        />
      ) : null}
    </div>
  )
}

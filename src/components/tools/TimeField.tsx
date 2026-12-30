import { useState, type KeyboardEvent } from 'react'
import { formatFieldTime, nudgeStep, parseFieldTime } from './timeRange'

interface TimeFieldProps {
  /** "Start" or "End": the field's visible name. */
  term: string
  /** Seconds. */
  value: number
  /** Asked to move this end to a time. The owner clamps it; the field then shows whatever the value becomes. */
  onCommit: (seconds: number) => void
  /** Id of the line that explains how to write a time, shared by both fields. */
  hintId: string
  /** The selection is kept on whole seconds: show no tenths, and nudge by a second. */
  whole?: boolean
}

/**
 * One end of the selection as a field that can be typed into. What is typed
 * is kept apart from the selection until Enter or leaving the field, so
 * half-typed times do not drag the selection around. Up and down nudge by a
 * tenth of a second, or by a whole second with Shift; on whole seconds, by a
 * second, or by five with Shift.
 */
export function TimeField({ term, value, onCommit, hintId, whole = false }: TimeFieldProps) {
  // Null when the field shows the selection as it is; a string while something is being typed.
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft === null) return
    const seconds = parseFieldTime(draft)
    // Nonsense is dropped: the field goes back to the time it had.
    if (seconds !== null) onCommit(seconds)
    setDraft(null)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commit()
    } else if (event.key === 'Escape' && draft !== null) {
      // Only when there is typing to take back, so Escape still does its usual job otherwise.
      event.preventDefault()
      event.stopPropagation()
      setDraft(null)
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const from = (draft === null ? null : parseFieldTime(draft)) ?? value
      const step = nudgeStep(whole, event.shiftKey)
      onCommit(from + (event.key === 'ArrowUp' ? step : -step))
      setDraft(null)
    }
  }

  return (
    <label className="flex h-10 cursor-text items-center justify-between gap-2 rounded-[10px] bg-white/5 px-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-seed">
      <span className="text-sm leading-4 font-medium text-ink/50">{term}</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={draft ?? formatFieldTime(value, whole)}
        aria-describedby={hintId}
        onChange={(event) => setDraft(event.target.value)}
        // The whole time is selected on entry, so typing replaces it.
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={onKeyDown}
        // The label wears the focus ring, so the field inside it stays bare.
        className="tnum w-full min-w-0 bg-transparent text-right text-sm font-medium outline-none"
      />
    </label>
  )
}

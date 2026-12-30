import type { KeyboardEvent } from 'react'

interface RadioGroupOptions<T extends string> {
  /** Names the group for screen readers. */
  label: string
  value: T | null
  /** Every choice, in the order the arrow keys walk them. */
  values: readonly T[]
  onChange: (value: T) => void
}

interface RadioGroup<T extends string> {
  /** For the element around the choices. */
  group: { role: 'radiogroup'; 'aria-label': string; onKeyDown: (event: KeyboardEvent<HTMLElement>) => void }
  /** For each choice, which must be a button. */
  radio: (value: T) => { role: 'radio'; 'aria-checked': boolean; 'data-value': T; tabIndex: 0 | -1; onClick: () => void }
}

/**
 * The behaviour of a row (or column, or grid) of choices of which one is on,
 * whatever it looks like: Tab reaches the chosen one only, and the arrow keys
 * move the choice and the focus with it, round the ends, as in a native radio
 * group. With nothing chosen, Tab reaches the first.
 */
export function useRadioGroup<T extends string>({ label, value, values, onChange }: RadioGroupOptions<T>): RadioGroup<T> {
  const tabStop = value !== null && values.includes(value) ? value : (values[0] ?? null)

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0 || values.length === 0) return
    // Only when the key was pressed on one of the choices, not in something nested inside the group.
    const from = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[role="radio"]') : null
    if (!from || !event.currentTarget.contains(from)) return
    event.preventDefault()
    const index = values.indexOf(from.dataset.value as T)
    const next = values[(Math.max(index, 0) + step + values.length) % values.length]
    onChange(next)
    // Focus follows the choice.
    event.currentTarget.querySelector<HTMLElement>(`[role="radio"][data-value="${CSS.escape(next)}"]`)?.focus()
  }

  return {
    group: { role: 'radiogroup', 'aria-label': label, onKeyDown },
    radio: (each) => ({ role: 'radio', 'aria-checked': each === value, 'data-value': each, tabIndex: each === tabStop ? 0 : -1, onClick: () => onChange(each) }),
  }
}

import { Check, Minus } from 'lucide-react'
import { useEffect, useRef } from 'react'

interface CheckboxProps {
  /** Read by screen readers: the box has no text beside it. */
  label: string
  checked: boolean
  /** Some, not all, of what this box stands for is ticked. Only a box that ticks others is ever mixed. */
  mixed?: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

const MARK = 'pointer-events-none absolute inset-0 m-auto hidden text-on-seed'

/** A real checkbox drawn in the room's style: a faint box that fills with the accent when ticked. */
export function Checkbox({ label, checked, mixed = false, disabled = false, onChange }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null)

  // "Mixed" has no HTML attribute; it can only be set on the element.
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed
  }, [mixed])

  return (
    <span className="relative inline-flex size-5 shrink-0">
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        // For styles and tests to read; assistive technology gets the state from the element itself.
        data-state={mixed ? 'mixed' : checked ? 'checked' : 'unchecked'}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer size-5 cursor-pointer appearance-none rounded-[6px] border border-white/10 bg-white/5 transition-colors checked:border-seed checked:bg-seed indeterminate:border-seed indeterminate:bg-seed disabled:cursor-default disabled:opacity-40"
      />
      <Check size={14} strokeWidth={3} className={`${MARK} peer-checked:block`} aria-hidden="true" />
      <Minus size={14} strokeWidth={3} className={`${MARK} peer-indeterminate:block`} aria-hidden="true" />
    </span>
  )
}

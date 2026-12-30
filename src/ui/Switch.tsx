import type { ButtonHTMLAttributes } from 'react'

interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'type' | 'children'> {
  checked: boolean
  onChange(checked: boolean): void
}

/**
 * An on/off switch: a track, and a knob that slides when it is on. Name it
 * with `aria-label` or `aria-labelledby`, or put it inside a `<label>`.
 */
export function Switch({ checked, onChange, className = '', ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`group relative h-5 w-9 shrink-0 rounded-full bg-white/15 transition-colors aria-checked:bg-seed ${className}`}
      {...rest}
    >
      <span aria-hidden className="absolute top-0.5 left-0.5 size-4 rounded-full bg-paper transition-transform group-aria-checked:translate-x-4" />
    </button>
  )
}

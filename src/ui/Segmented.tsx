import { Tip } from './Tip'
import { useRadioGroup } from './useRadioGroup'
interface SegmentedProps<T extends string> {
  /** Names the group for screen readers. */
  label: string
  value: T
  /** An option with `disabled` is shown dimmed and cannot be chosen; `title` is what its bubble says on hover. */
  options: readonly { value: T; label: string; disabled?: boolean; title?: string }[]
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  disabled?: boolean
  /** Stretch to the width of the container, splitting it evenly. */
  fill?: boolean
}

/** A row of mutually exclusive choices, for two to four short options. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = 'md',
  disabled = false,
  fill = false,
}: SegmentedProps<T>) {
  const height = size === 'sm' ? 'h-8 text-xs' : 'h-10 text-sm'
  const { group, radio } = useRadioGroup({ label, value, values: options.filter((option) => !option.disabled || option.value === value).map((option) => option.value), onChange })
  return (
    <div
      {...group}
      aria-disabled={disabled || undefined}
      className={`rounded-ctl bg-raised p-1 ${fill ? 'flex w-full min-w-0' : 'inline-flex'} ${height} ${disabled ? 'opacity-40' : ''}`}
    >
      {options.map((option) => {
        const selected = option.value === value
        // A choice that cannot be made stays reachable by the pointer, so its bubble can say why.
        const off = option.disabled === true && !selected
        return (
          <Tip key={option.value} label={option.title}>
            <button
              type="button"
              {...radio(option.value)}
              {...(off ? { onClick: undefined, 'aria-disabled': true } : {})}
              aria-description={option.title}
              disabled={disabled}
              className={`rounded-[8px] font-medium whitespace-nowrap transition-colors ${size === 'sm' && fill ? 'px-2' : 'px-3'} ${fill ? 'flex-1' : ''} ${
                selected ? 'bg-hover text-ink' : off ? 'cursor-default text-ink-3 opacity-50' : 'text-ink-3 hover:text-ink'
              }`}
            >
              {option.label}
            </button>
          </Tip>
        )
      })}
    </div>
  )
}

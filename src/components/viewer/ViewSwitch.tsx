import { Columns2, RectangleHorizontal, Rows2, type LucideIcon } from 'lucide-react'
import { useStudio } from '../../studio/store'
import type { CompareMode } from '../../studio/types'
import { GLASS } from './glass'
import { useRadioGroup } from '../../ui/useRadioGroup'

const VIEWS: readonly { value: CompareMode; label: string; icon: LucideIcon }[] = [
  { value: 'split', label: 'Split', icon: Rows2 },
  { value: 'compare', label: 'Compare', icon: Columns2 },
  { value: 'final', label: 'Final', icon: RectangleHorizontal },
]

/** The pill floating over the foot of the picture: how the result is shown against the original. */
export function ViewSwitch() {
  const compare = useStudio((s) => s.compare)
  const setCompare = useStudio((s) => s.setCompare)
  const { group, radio } = useRadioGroup({ label: 'View', value: compare, values: VIEWS.map((view) => view.value), onChange: setCompare })

  return (
    <div
      {...group}
      className={`absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-full p-1 ${GLASS}`}
      // The picture underneath toggles play when clicked.
      onClick={(event) => event.stopPropagation()}
    >
      {VIEWS.map(({ value, label, icon: Icon }) => {
        const chosen = value === compare
        return (
          <button
            key={value}
            type="button"
            {...radio(value)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium whitespace-nowrap transition-colors ${
              chosen ? 'bg-white/15 text-ink' : 'text-ink-2 hover:text-ink'
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        )
      })}
    </div>
  )
}

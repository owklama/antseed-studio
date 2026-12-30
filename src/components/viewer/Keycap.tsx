import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Delete, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { QUIET_RIM, RIM_MASK, seed } from './rim'

/*
  A drawn key: a face with a soft sheen from top to bottom, a 1px lit rim, and
  a darker lip under it that gives it height. A lit key takes the accent in
  its face, its rim and a restrained glow, as the walkthrough's current step does.
*/

const QUIET_FACE = 'linear-gradient(#2c2d31, #1b1c1f)'
const QUIET_SHADOW = '0 2px 0 #08080a, 0 3px 6px rgb(0 0 0 / 0.4)'

// Mixed into the face's own greys, not laid over them, so a lit key stays solid on any background.
const seedOn = (percent: number, base: string) => `color-mix(in srgb, var(--color-seed) ${percent}%, ${base})`
const LIT_FACE = `linear-gradient(${seedOn(32, '#2c2d31')}, ${seedOn(18, '#1b1c1f')})`
const LIT_RIM = `linear-gradient(${seed(75)}, ${seed(50)} 46%, ${seed(18)})`
const LIT_SHADOW = `inset 0 0 12px ${seed(18)}, 0 2px 0 ${seedOn(14, '#08080a')}, 0 8px 20px ${seed(16)}`

/** Keys better drawn than spelled. */
const KEY_ICONS: Partial<Record<string, LucideIcon>> = {
  arrowleft: ArrowLeft,
  arrowright: ArrowRight,
  arrowup: ArrowUp,
  arrowdown: ArrowDown,
  backspace: Delete,
}

interface KeyLegendProps {
  /** The key's id, which is `KeyboardEvent.key` lower-cased. */
  id: string
  /** The key's name. Empty where nothing reads it (the drawing). */
  name: string
  iconClass: string
}

/** What is on a key: its icon if it is drawn as one, with the name kept for screen readers, or its name. */
export function KeyLegend({ id, name, iconClass }: KeyLegendProps) {
  const Icon = KEY_ICONS[id]
  if (!Icon) return <>{name}</>
  return (
    <>
      <Icon className={iconClass} aria-hidden="true" />
      {name ? <span className="sr-only">{name}</span> : null}
    </>
  )
}

interface KeycapProps {
  lit: boolean
  /** `kbd` where the key is part of the text (a shortcut's row); `span` in the drawing, which is decoration. */
  as?: 'kbd' | 'span'
  /** Size, corner radius and type size: the cap itself only draws the surface. */
  className: string
  children: ReactNode
}

export function Keycap({ lit, as: Tag = 'span', className, children }: KeycapProps) {
  return (
    <Tag
      className={`relative inline-flex shrink-0 items-center justify-center font-sans font-medium whitespace-nowrap transition-[box-shadow,color] duration-150 ease-out motion-reduce:transition-none ${
        lit ? 'text-seed' : 'text-ink-2'
      } ${className}`}
      style={{ backgroundImage: lit ? LIT_FACE : QUIET_FACE, boxShadow: lit ? LIT_SHADOW : QUIET_SHADOW }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-[inherit]"
        style={{ ...RIM_MASK, backgroundImage: lit ? LIT_RIM : QUIET_RIM }}
      />
      <span className="relative inline-flex items-center">{children}</span>
    </Tag>
  )
}

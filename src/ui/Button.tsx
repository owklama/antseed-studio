import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'light' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'
type Shape = 'soft' | 'pill'

const BASE =
  'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap ' +
  'transition-colors disabled:opacity-40'

// A button that is off does not light up under the pointer: the hover colours are for `:enabled` only.
const VARIANTS: Record<Variant, string> = {
  // Mint is for the action that spends or commits: generate, connect.
  primary: 'bg-seed text-on-seed enabled:hover:bg-seed-bright',
  // White is for leaving with the result: export, choose video.
  light: 'bg-paper text-on-paper enabled:hover:bg-ink',
  secondary: 'bg-raised text-ink enabled:hover:bg-hover',
  ghost: 'text-ink-2 enabled:hover:bg-raised enabled:hover:text-ink',
  danger: 'bg-raised text-danger hover:bg-danger/15',
}

const SIZES: Record<Size, string> = {
  // Toolbar height.
  sm: 'h-8 px-3 text-[0.8125rem]',
  // Transport and top bar height.
  md: 'h-9 px-4 text-sm',
  // The one big button at the foot of the tool panel.
  lg: 'h-13 px-6 text-lg font-semibold',
}

const SHAPES: Record<Shape, Record<Size, string>> = {
  soft: { sm: 'rounded-[10px]', md: 'rounded-ctl', lg: 'rounded-card' },
  pill: { sm: 'rounded-full', md: 'rounded-full', lg: 'rounded-full' },
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  shape?: Shape
  children: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  shape = 'soft',
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${SHAPES[shape][size]} ${className}`}
      {...rest}
    />
  )
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Read by screen readers and shown as the tooltip. Required: the button has no text. */
  label: string
  size?: 'sm' | 'md' | 'lg'
  /** 'round' for transport-style controls, 'soft' for toolbar ones. */
  shape?: 'soft' | 'round'
  /** 'filled' sits on a dark disc, one step up from the stage; 'bare' shows its surface only on hover. */
  tone?: 'filled' | 'bare'
  active?: boolean
  children: ReactNode
}

const ICON_SIZES = { sm: 'size-8', md: 'size-9', lg: 'size-12' }

export function IconButton({
  label,
  size = 'md',
  shape = 'soft',
  tone = 'bare',
  active = false,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  const radius = shape === 'round' ? 'rounded-full' : size === 'sm' ? 'rounded-[10px]' : 'rounded-ctl'
  const surface =
    tone === 'filled'
      ? 'bg-well text-ink enabled:hover:bg-raised'
      : active
        ? 'bg-raised text-ink enabled:hover:bg-hover'
        : 'text-ink-2 enabled:hover:bg-raised enabled:hover:text-ink'
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center justify-center transition-colors disabled:opacity-40 ${ICON_SIZES[size]} ${radius} ${surface} ${className}`}
      {...rest}
    />
  )
}

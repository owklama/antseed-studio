import type { ButtonHTMLAttributes } from 'react'
import type { Page } from '../../app/page'
import { Badge } from './Badge'
import { NAV_BADGES, navWordClass } from './navStyles'

interface NavWordProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className' | 'children'> {
  /** The page the word leads to. */
  page: Page
  label: string
  /** This is the page being shown. */
  current: boolean
  /** The word's menu is open. */
  open?: boolean
}

/** One word on the top bar: a button that leads to a page, with room after it for a badge. */
export function NavWord({ page, label, current, open = false, ...button }: NavWordProps) {
  const badge = NAV_BADGES[page]
  return (
    <button type="button" aria-current={current ? 'page' : undefined} className={navWordClass(current, open)} {...button}>
      {label}
      {badge ? <Badge kind={badge} /> : null}
    </button>
  )
}

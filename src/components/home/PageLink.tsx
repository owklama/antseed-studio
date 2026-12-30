import type { MouseEvent, ReactNode } from 'react'
import type { Page } from '../../app/page'
import { pageHref } from './actions'

interface PageLinkProps {
  /** The page the link's address names. */
  page: Page
  /** What a plain click does: show the page, and whatever goes with it (a model, a tool). */
  onOpen: () => void
  className?: string
  children: ReactNode
  /** For cards that play a clip while pointed at or focused. */
  onPointer?: (over: boolean) => void
  onFocusChange?: (focused: boolean) => void
}

/**
 * A link to one of the studio's pages. A plain click changes the page in
 * place; a click meant for a new tab or window is left to the browser, which
 * opens the page's address.
 */
export function PageLink({ page, onOpen, className, children, onPointer, onFocusChange }: PageLinkProps) {
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onOpen()
  }
  return (
    <a
      href={pageHref(page)}
      onClick={click}
      onPointerEnter={onPointer ? () => onPointer(true) : undefined}
      onPointerLeave={onPointer ? () => onPointer(false) : undefined}
      onFocus={onFocusChange ? () => onFocusChange(true) : undefined}
      onBlur={onFocusChange ? () => onFocusChange(false) : undefined}
      className={className}
    >
      {children}
    </a>
  )
}

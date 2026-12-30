import type { Page } from '../../app/page'
import type { MenuBadge } from './menus'

// 8px inside each word and 4px between them: the words themselves stand 20px apart.
const WORD =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] px-2 text-base font-medium whitespace-nowrap transition-colors motion-reduce:transition-none'

/**
 * How a word on the top bar is drawn: white for the page being shown, under
 * the pointer, and while its menu is open. The pill behind the words is one
 * shared piece, NavBubble, so no word has a ground of its own.
 */
export function navWordClass(current: boolean, open = false): string {
  const ink = current || open ? 'text-white' : 'text-[#8a8a8a] hover:text-white'
  return `${WORD} ${ink}`
}

/** A badge worn after a word on the bar, for a page that has just arrived. Nothing wears one yet. */
export const NAV_BADGES: Partial<Record<Page, Exclude<MenuBadge, 'soon'>>> = {}
